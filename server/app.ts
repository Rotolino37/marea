import type { IncomingMessage, ServerResponse } from 'node:http';
import { existsSync, readFileSync, statSync, createReadStream } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { checkTotp, checkVerifier, hmac, makeVerifier, newTotpSecret, otpauth, random, safeEqual, sha256, urlToken } from './crypto';
import { Store, newId, type Role, type Settings, type User } from './store';
import { aiForward, aiTarget, deeplCall, fetchFeeds, get, getFollow, modelFile, modelPathOk, proxyAllowed, yahooDetail, yahooGet, yahooSummary } from './net';
import { VERSION, type Config } from './config';
import { sendMail, validEmail } from './mail';
import { computeWeek, parseYahooChart, renderWeek, type Snapshot } from './weekly';

class HttpError extends Error { constructor(public status: number, msg: string, public code?: string) { super(msg); } }
const bad = (msg: string, code?: string) => new HttpError(400, msg, code);

interface Session { id: string; uid: string; role: Role; created: number; seen: number; ip: string }
interface Ticket { secret: string; purpose: 'setup' | 'invite' | 'reenroll' | 'totp' | 'recover'; uid?: string; username: string; expires: number }
interface Ctx { req: IncomingMessage; res: ServerResponse; url: URL; ip: string; secure: boolean; origin: string; session?: Session; user?: User }

const USERNAME = /^[a-z0-9][a-z0-9._-]{2,31}$/;
const KDF_MIN = 300_000, KDF_MAX = 5_000_000;
const COOKIE = '__Host-marea_sid';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};

class Limiter {
  private m = new Map<string, number[]>();
  count(key: string, win: number) { const now = Date.now(); const a = (this.m.get(key) || []).filter((t) => now - t < win); this.m.set(key, a); return a.length; }
  hit(key: string) { const a = this.m.get(key) || []; a.push(Date.now()); this.m.set(key, a); }
  clear(key: string) { this.m.delete(key); }
  sweep() { const now = Date.now(); for (const [k, a] of this.m) if (!a.some((t) => now - t < 3600_000)) this.m.delete(k); }
}

export class App {
  sessions = new Map<string, Session>();
  tickets = new Map<string, Ticket>();
  limiter = new Limiter();
  private index = '';
  private csp = '';

  constructor(public cfg: Config, public store: Store) {}

  init() {
    const idx = join(this.cfg.staticDir, 'index.html');
    this.index = existsSync(idx) ? readFileSync(idx, 'utf8') : '<!doctype html><title>Marea</title><p>Interfaccia non trovata.</p>';
    const hashes = [...this.index.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
    this.csp = [
      "default-src 'self'", `script-src 'self' 'wasm-unsafe-eval' ${hashes.join(' ')}`.trim(), "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:", "font-src 'self'", "connect-src 'self'", "worker-src 'self' blob:", "manifest-src 'self'",
      "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
    ].join('; ');
    setInterval(() => this.sweep(), 60_000).unref();
    setInterval(() => { this.weeklyTick().catch(() => {}); }, 10 * 60_000).unref();
    setTimeout(() => { this.weeklyTick().catch(() => {}); }, 30_000).unref();
  }

  private sweep() {
    const now = Date.now();
    for (const [k, s] of this.sessions) if (this.expired(s, now)) this.sessions.delete(k);
    for (const [k, t] of this.tickets) if (t.expires < now) this.tickets.delete(k);
    const before = this.store.state.invites.length;
    this.store.state.invites = this.store.state.invites.filter((i) => i.expires > now);
    if (this.store.state.invites.length !== before) this.store.save();
    this.limiter.sweep();
  }
  private sending = false;
  async weeklyTick(now = new Date()) {
    const st = this.store.state;
    if (!st.smtp || this.sending) return;
    this.sending = true;
    try {
      for (const u of st.users) {
        const m = u.mail;
        if (!m?.enabled || u.status !== 'active' || now.getDay() !== m.day || now.getHours() < 8) continue;
        if (m.lastSent && now.getTime() - Date.parse(m.lastSent) < 6 * 864e5) continue;
        if (m.lastErrorAt && now.getTime() - m.lastErrorAt < 3600_000) continue;
        await this.sendWeekly(u).catch(() => {});
      }
    } finally { this.sending = false; }
  }

  async sendWeekly(u: User): Promise<void> {
    const st = this.store.state, m = u.mail;
    if (!st.smtp) throw bad('Il server di posta non è configurato.');
    if (!m || !validEmail(m.to)) throw bad('Indirizzo email non valido.');
    const raw = this.store.readVault(u.id, 's');
    if (!raw) throw bad('Nessun riepilogo disponibile: apri Marea una volta con l’email attiva.');
    const snap = JSON.parse(raw.toString('utf8')) as Snapshot;
    const cache = new Map<string, Promise<ReturnType<typeof parseYahooChart>>>();
    const fetchChart = (sym: string) => {
      let p = cache.get(sym);
      if (!p) {
        p = get(new URL(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=1mo&interval=1d&includePrePost=false`))
          .then((r) => (r.status === 200 ? parseYahooChart(JSON.parse(r.body.toString('utf8'))) : null)).catch(() => null);
        cache.set(sym, p);
      }
      return p;
    };
    try {
      const week = await computeWeek(snap, fetchChart);
      const mail = renderWeek(week, m.lang, this.cfg.publicUrl || null);
      await sendMail({ ...st.smtp, name: 'Marea' }, { to: m.to, ...mail });
      m.lastSent = new Date().toISOString(); delete m.lastError; delete m.lastErrorAt;
      this.store.audit('mail.sent', { user: u.username });
    } catch (e) {
      m.lastError = (e as Error).message.slice(0, 200); m.lastErrorAt = Date.now();
      this.store.audit('mail.failed', { user: u.username, detail: m.lastError });
      throw e;
    } finally { this.store.save(); }
  }

  private expired(s: Session, now = Date.now()) {
    const st = this.store.state.settings;
    return now - s.seen > st.sessionIdleMin * 60_000 || now - s.created > st.sessionMaxHours * 3600_000;
  }

  handle = async (req: IncomingMessage, res: ServerResponse, tlsSocket: boolean) => {
    const fwdProto = this.cfg.trustProxy ? String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() : '';
    const secure = tlsSocket || fwdProto === 'https';
    const host = String((this.cfg.trustProxy && req.headers['x-forwarded-host']) || req.headers.host || 'localhost').split(',')[0].trim();
    const ctx: Ctx = { req, res, url: new URL(req.url || '/', 'http://x'), ip: this.ip(req), secure, origin: `${secure ? 'https' : 'http'}://${host}` };
    this.headers(res, secure);
    try {
      const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
      if (!secure && !local) {
        if (ctx.url.pathname === '/api/health') return this.json(res, 200, { ok: true });
        throw new HttpError(403, 'Marea va aperta con https://: senza HTTPS il browser non può cifrare i dati. Usa l\'indirizzo https o un proxy con certificato.', 'insecure');
      }
      if (ctx.url.pathname.startsWith('/api/')) await this.api(ctx);
      else this.static(ctx);
    } catch (e) {
      const err = e instanceof HttpError ? e : new HttpError(500, 'Errore interno del server');
      if (!(e instanceof HttpError)) console.error(new Date().toISOString(), req.method, ctx.url.pathname, e);
      if (res.headersSent) { res.end(); return; }
      if (!ctx.url.pathname.startsWith('/api/') && err.code === 'insecure') {
        res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Marea</title><body style="font:16px system-ui;max-width:560px;margin:60px auto;padding:0 20px"><h1>Serve HTTPS</h1><p>${err.message}</p>`);
        return;
      }
      this.json(res, err.status, { error: err.message, code: err.code });
    }
  };

  private ip(req: IncomingMessage): string {
    const sock = (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
    if (!this.cfg.trustProxy) return sock;
    const xff = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
    return (xff[xff.length - 1] || sock).replace(/^::ffff:/, '');
  }

  private headers(res: ServerResponse, secure: boolean) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy', this.csp);
    if (secure && this.cfg.hsts) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  }

  private json(res: ServerResponse, status: number, body: unknown, extra: Record<string, string | string[]> = {}) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra });
    res.end(JSON.stringify(body));
  }

  private static(ctx: Ctx) {
    const { res, url, req } = ctx;
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'metodo non consentito');
    let path: string;
    try { path = decodeURIComponent(url.pathname); } catch { throw bad('indirizzo non valido'); }
    const root = resolve(this.cfg.staticDir);
    const file = resolve(root, '.' + path);
    if (path !== '/' && path !== '/index.html' && (file === root || file.startsWith(root + sep)) && existsSync(file) && statSync(file).isFile()) {
      const immutable = path.startsWith('/assets/');
      res.writeHead(200, { 'Content-Type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache', 'Content-Length': statSync(file).size });
      if (req.method === 'HEAD') { res.end(); return; }
      createReadStream(file).pipe(res);
      return;
    }
    if (extname(path) && path !== '/index.html') throw new HttpError(404, 'non trovato');
    res.writeHead(200, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : this.index);
  }

  private body(req: IncomingMessage, max: number): Promise<Buffer> {
    return new Promise((ok, ko) => {
      const len = +(req.headers['content-length'] || 0);
      if (len > max) { ko(new HttpError(413, 'richiesta troppo grande')); req.resume(); return; }
      const chunks: Buffer[] = []; let n = 0;
      req.on('data', (c: Buffer) => { n += c.length; if (n > max) { ko(new HttpError(413, 'richiesta troppo grande')); req.destroy(); return; } chunks.push(c); });
      req.on('end', () => ok(Buffer.concat(chunks)));
      req.on('error', ko);
    });
  }
  private async jsonBody(ctx: Ctx, max = 256 * 1024): Promise<Record<string, any>> {
    const b = await this.body(ctx.req, max);
    try { const v = JSON.parse(b.toString('utf8') || '{}'); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch {}
    throw bad('richiesta non valida');
  }

  private cookie(ctx: Ctx): string | null {
    const m = new RegExp(`(?:^|;\\s*)${COOKIE.replace(/[$]/g, '\\$')}=([A-Za-z0-9_-]{20,})`).exec(String(ctx.req.headers.cookie || ''));
    return m ? m[1] : null;
  }
  private loadSession(ctx: Ctx) {
    const tok = this.cookie(ctx);
    if (!tok) return;
    const s = this.sessions.get(sha256(tok));
    const u = s && this.store.user(s.uid);
    if (!s || !u || u.status !== 'active' || this.expired(s)) { if (s) this.sessions.delete(s.id); return; }
    s.seen = Date.now();
    ctx.session = s; ctx.user = u;
  }
  private startSession(ctx: Ctx, u: User): string[] {
    const tok = urlToken();
    const id = sha256(tok);
    this.sessions.set(id, { id, uid: u.id, role: u.role, created: Date.now(), seen: Date.now(), ip: ctx.ip });
    return [`${COOKIE}=${tok}; Path=/; HttpOnly; Secure; SameSite=Strict`];
  }
  private endSessions(uid: string) { for (const [k, s] of this.sessions) if (s.uid === uid) this.sessions.delete(k); }
  private need(ctx: Ctx, role?: Role): User {
    if (!ctx.user) throw new HttpError(401, 'Sessione scaduta: accedi di nuovo.', 'auth');
    if (role && ctx.user.role !== role) throw new HttpError(403, 'Operazione non consentita per questo account.');
    return ctx.user;
  }

  private guard(ctx: Ctx, scope: string, max = 10, winMs = 15 * 60_000) {
    if (this.limiter.count(`${scope}:${ctx.ip}`, winMs) >= max) throw new HttpError(429, 'Troppi tentativi: riprova fra qualche minuto.', 'rate');
  }
  private failed(ctx: Ctx, scope: string) { this.limiter.hit(`${scope}:${ctx.ip}`); }

  private async userCheck(ctx: Ctx, u: User | undefined, authKey: unknown, code: unknown, scope: string, verifier = u?.verifier): Promise<User> {
    const now = Date.now();
    const pwOk = await checkVerifier(verifier, String(authKey || ''));
    if (u && u.lockedUntil > now) { this.store.audit('login.locked', { user: u.username, ip: ctx.ip }); this.store.save(); throw new HttpError(429, 'Account bloccato temporaneamente per troppi tentativi.', 'locked'); }
    const step = u && pwOk ? checkTotp(u.totp.secret, code, u.totp.last) : null;
    if (!u || !pwOk || step == null || u.status !== 'active') {
      this.failed(ctx, scope);
      if (u) {
        u.failed++;
        if (u.failed >= 5) u.lockedUntil = now + Math.min(60, 2 ** (u.failed - 5)) * 60_000;
        this.store.audit(scope + '.fail', { user: u.username, ip: ctx.ip, detail: !pwOk ? 'password' : step == null ? 'codice' : u.status });
        this.store.save();
      } else this.store.audit(scope + '.fail', { ip: ctx.ip, detail: 'utente sconosciuto' });
      await new Promise((r) => setTimeout(r, 300 + Math.random() * 300));
      throw new HttpError(401, u?.status === 'disabled' && pwOk && step != null ? 'Account disattivato dall\'amministratore.' : 'Nome utente, password o codice non validi.', 'credentials');
    }
    u.totp.last = step; u.failed = 0; u.lockedUntil = 0;
    return u;
  }

  private fakeKdf(username: string) { return { salt: hmac(this.store.secret, 'kdf:' + username).subarray(0, 16).toString('base64'), iter: 600_000 }; }
  private kdfOk(k: any, min = KDF_MIN) { return k && typeof k.salt === 'string' && /^[A-Za-z0-9+/=]{20,32}$/.test(k.salt) && Number.isInteger(k.iter) && k.iter >= min && k.iter <= KDF_MAX; }
  private keyOk(k: unknown) { return typeof k === 'string' && /^[A-Za-z0-9+/=]{43,44}$/.test(k); }
  private headerOk(h: unknown) { return !!h && typeof h === 'object' && !Array.isArray(h) && JSON.stringify(h).length < 64 * 1024; }
  private ticket(id: unknown, purpose: Ticket['purpose']): Ticket {
    const t = this.tickets.get(String(id || ''));
    if (!t || t.purpose !== purpose || t.expires < Date.now()) throw bad('Procedura scaduta: ricomincia.', 'ticket');
    return t;
  }
  private newTicket(t: Omit<Ticket, 'secret' | 'expires'> & { secret?: string }) {
    const id = urlToken();
    const full: Ticket = { secret: newTotpSecret(), expires: Date.now() + 15 * 60_000, ...t };
    this.tickets.set(id, full);
    return { ticket: id, secret: full.secret, otpauth: otpauth(full.secret, full.username) };
  }
  private base(ctx: Ctx) { return this.cfg.publicUrl || ctx.origin; }
  private findInvite(token: unknown) {
    const h = sha256(String(token || ''));
    const inv = this.store.state.invites.find((i) => safeEqual(i.hash, h));
    if (!inv || inv.expires < Date.now()) throw new HttpError(404, 'Link non valido o scaduto: chiedine uno nuovo all\'amministratore.', 'invite');
    return inv;
  }
  private publicUser(u: User) {
    let size = 0;
    try { size = statSync(join(this.store.vaultDir, `${u.id}.d.enc`)).size; } catch {}
    return { id: u.id, username: u.username, role: u.role, created: u.created, status: u.status, lastLogin: u.lastLogin || null, locked: u.lockedUntil > Date.now(), size, version: u.vaultVersion };
  }

  private async api(ctx: Ctx) {
    const { req, res, url } = ctx;
    const m = req.method || 'GET';
    const p = url.pathname;
    if (m !== 'GET' && m !== 'HEAD') {
      if (req.headers['x-marea'] !== '1') throw new HttpError(403, 'richiesta non consentita');
      const o = req.headers.origin;
      if (o && o !== ctx.origin && o !== this.cfg.publicUrl) throw new HttpError(403, 'origine non consentita');
    }
    this.loadSession(ctx);
    const st = this.store.state;
    const setup = !this.store.adminExists;
    const J = (body: unknown, status = 200, extra: Record<string, string | string[]> = {}) => this.json(res, status, body, extra);

    if (p === '/api/health') return J({ ok: true, version: VERSION });
    if (p === '/api/status' && m === 'GET')
      return J({ version: VERSION, setup, session: ctx.user ? { username: ctx.user.username, role: ctx.user.role, idleMin: st.settings.sessionIdleMin } : null, allowCustomFeeds: st.settings.allowCustomFeeds });

    if (p === '/api/setup/start' && m === 'POST') {
      if (!setup) throw new HttpError(409, 'Configurazione già completata.');
      this.guard(ctx, 'setup', 8);
      const b = await this.jsonBody(ctx);
      const username = String(b.username || '').trim().toLowerCase();
      if (!st.setupHash || !safeEqual(sha256(String(b.token || '').trim().toUpperCase()), st.setupHash)) { this.failed(ctx, 'setup'); this.store.audit('setup.fail', { ip: ctx.ip }); throw new HttpError(401, 'Codice di configurazione non valido.', 'token'); }
      if (!USERNAME.test(username)) throw bad('Nome utente: da 3 a 32 caratteri fra lettere minuscole, numeri, punto, trattino e trattino basso.');
      return J(this.newTicket({ purpose: 'setup', username }));
    }
    if (p === '/api/setup/finish' && m === 'POST') {
      if (!setup) throw new HttpError(409, 'Configurazione già completata.');
      this.guard(ctx, 'setup', 8);
      const b = await this.jsonBody(ctx);
      if (!st.setupHash || !safeEqual(sha256(String(b.token || '').trim().toUpperCase()), st.setupHash)) { this.failed(ctx, 'setup'); throw new HttpError(401, 'Codice di configurazione non valido.', 'token'); }
      const t = this.ticket(b.ticket, 'setup');
      if (!this.kdfOk(b.kdf) || !this.keyOk(b.authKey)) throw bad('dati di accesso non validi');
      const step = checkTotp(t.secret, b.code);
      if (step == null) { this.failed(ctx, 'setup'); throw bad('Codice dell\'app di autenticazione non valido: controlla l\'ora del telefono e riprova.', 'totp'); }
      const u: User = { id: newId(), username: t.username, role: 'admin', created: new Date().toISOString(), status: 'active', kdf: b.kdf, verifier: await makeVerifier(b.authKey), totp: { secret: t.secret, last: step }, failed: 0, lockedUntil: 0, vaultVersion: 0, lastLogin: new Date().toISOString() };
      st.users.push(u);
      this.store.clearSetup();
      this.tickets.delete(String(b.ticket));
      this.store.audit('setup.done', { user: u.username, ip: ctx.ip });
      this.store.save();
      return J({ ok: true, username: u.username, role: u.role }, 200, { 'Set-Cookie': this.startSession(ctx, u) });
    }
    if (setup && p !== '/api/setup/start') throw new HttpError(409, 'Configurazione iniziale da completare.', 'setup');

    if (p === '/api/prelogin' && m === 'POST') {
      const b = await this.jsonBody(ctx);
      const name = String(b.username || '').trim().toLowerCase();
      const u = this.store.byName(name);
      return J({ kdf: u ? u.kdf : this.fakeKdf(name) });
    }
    if (p === '/api/login' && m === 'POST') {
      this.guard(ctx, 'login', 20);
      const b = await this.jsonBody(ctx);
      const u = await this.userCheck(ctx, this.store.byName(String(b.username || '')), b.authKey, b.code, 'login');
      u.lastLogin = new Date().toISOString();
      this.store.audit('login', { user: u.username, ip: ctx.ip });
      this.store.save();
      return J({ ok: true, username: u.username, role: u.role }, 200, { 'Set-Cookie': this.startSession(ctx, u) });
    }
    if (p === '/api/unlock' && m === 'POST') {
      const u = this.need(ctx);
      this.guard(ctx, 'unlock', 10);
      const b = await this.jsonBody(ctx);
      if (!(await checkVerifier(u.verifier, String(b.authKey || '')))) {
        this.failed(ctx, 'unlock');
        if (this.limiter.count(`unlock:${ctx.ip}`, 15 * 60_000) >= 5) { this.sessions.delete(ctx.session!.id); this.store.audit('unlock.fail.logout', { user: u.username, ip: ctx.ip }); this.store.save(); throw new HttpError(401, 'Troppi tentativi: accedi di nuovo.', 'auth'); }
        throw new HttpError(401, 'Password non corretta.', 'credentials');
      }
      return J({ ok: true });
    }
    if (p === '/api/logout' && m === 'POST') {
      if (ctx.session) this.sessions.delete(ctx.session.id);
      return J({ ok: true }, 200, { 'Set-Cookie': [`${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`] });
    }

    if (p === '/api/recover/prelogin' && m === 'POST') {
      const b = await this.jsonBody(ctx);
      const name = String(b.username || '').trim().toLowerCase();
      const u = this.store.byName(name);
      return J({ kdf: u?.rec ? u.rec.kdf : { ...this.fakeKdf('rec:' + name), iter: 200_000 } });
    }
    if (p === '/api/recover/start' && m === 'POST') {
      this.guard(ctx, 'recover', 8);
      const b = await this.jsonBody(ctx);
      const cand = this.store.byName(String(b.username || ''));
      const real = await this.userCheck(ctx, cand?.rec ? cand : undefined, b.recAuth, b.code, 'recover', cand?.rec?.verifier);
      this.store.save();
      const t = urlToken();
      this.tickets.set(t, { secret: '', purpose: 'recover', uid: real.id, username: real.username, expires: Date.now() + 10 * 60_000 });
      return J({ ticket: t, header: JSON.parse(this.store.readVault(real.id, 'h')?.toString('utf8') || 'null') });
    }
    if (p === '/api/recover/finish' && m === 'POST') {
      const b = await this.jsonBody(ctx);
      const t = this.ticket(b.ticket, 'recover');
      const u = this.store.user(t.uid!);
      if (!u || !this.kdfOk(b.kdf) || !this.keyOk(b.authKey) || !this.headerOk(b.header)) throw bad('dati non validi');
      u.kdf = b.kdf; u.verifier = await makeVerifier(b.authKey);
      this.store.writeVault(u.id, 'h', Buffer.from(JSON.stringify(b.header)));
      this.endSessions(u.id);
      this.tickets.delete(String(b.ticket));
      this.store.audit('recover', { user: u.username, ip: ctx.ip });
      this.store.save();
      return J({ ok: true, username: u.username, role: u.role }, 200, { 'Set-Cookie': this.startSession(ctx, u) });
    }

    const inv = /^\/api\/invite\/(start|finish|info)$/.exec(p);
    if (inv && m === 'POST') {
      this.guard(ctx, 'invite', 12);
      const b = await this.jsonBody(ctx);
      let i;
      try { i = this.findInvite(b.token); } catch (e) { this.failed(ctx, 'invite'); throw e; }
      const target = i.userId ? this.store.user(i.userId) : undefined;
      if (inv[1] === 'info') return J({ kind: i.kind, username: i.username, kdf: target?.kdf ?? null, expires: i.expires });
      if (inv[1] === 'start') {
        if (i.kind === 'reenroll') {
          if (!target || !(await checkVerifier(target.verifier, String(b.authKey || '')))) { this.failed(ctx, 'invite'); throw new HttpError(401, 'Password non corretta.', 'credentials'); }
          return J(this.newTicket({ purpose: 'reenroll', uid: target.id, username: target.username }));
        }
        return J(this.newTicket({ purpose: 'invite', username: i.username }));
      }
      const t = this.ticket(b.ticket, i.kind === 'reenroll' ? 'reenroll' : 'invite');
      const step = checkTotp(t.secret, b.code);
      if (step == null) { this.failed(ctx, 'invite'); throw bad('Codice dell\'app di autenticazione non valido: controlla l\'ora del telefono e riprova.', 'totp'); }
      let u: User;
      if (i.kind === 'reenroll') {
        if (!target || t.uid !== target.id) throw bad('Procedura non valida.');
        u = target; u.totp = { secret: t.secret, last: step }; u.failed = 0; u.lockedUntil = 0;
        this.store.audit('totp.reenrolled', { user: u.username, ip: ctx.ip });
      } else {
        if (this.store.byName(i.username)) throw new HttpError(409, 'Nome utente già in uso.');
        if (!this.kdfOk(b.kdf) || !this.keyOk(b.authKey) || !this.kdfOk(b.rec?.kdf, 100_000) || !this.keyOk(b.rec?.auth) || !this.headerOk(b.header)) throw bad('dati di accesso non validi');
        u = { id: newId(), username: i.username, role: 'user', created: new Date().toISOString(), status: 'active', kdf: b.kdf, verifier: await makeVerifier(b.authKey),
          rec: { kdf: b.rec.kdf, verifier: await makeVerifier(b.rec.auth) }, totp: { secret: t.secret, last: step }, failed: 0, lockedUntil: 0, vaultVersion: 0, lastLogin: new Date().toISOString() };
        this.store.writeVault(u.id, 'h', Buffer.from(JSON.stringify(b.header)));
        st.users.push(u);
        this.store.audit('user.created', { user: u.username, ip: ctx.ip, detail: 'invito di ' + i.by });
      }
      st.invites = st.invites.filter((x) => x.id !== i.id);
      this.tickets.delete(String(b.ticket));
      this.store.save();
      return J({ ok: true, username: u.username, role: u.role }, 200, { 'Set-Cookie': this.startSession(ctx, u) });
    }

    if (p === '/api/account/password' && m === 'POST') {
      const u = this.need(ctx);
      this.guard(ctx, 'account', 10);
      const b = await this.jsonBody(ctx);
      await this.userCheck(ctx, u, b.authKey, b.code, 'account');
      if (!this.kdfOk(b.kdf) || !this.keyOk(b.newAuthKey) || (u.role === 'user' && !this.headerOk(b.header))) throw bad('dati non validi');
      u.kdf = b.kdf; u.verifier = await makeVerifier(b.newAuthKey);
      if (u.role === 'user') this.store.writeVault(u.id, 'h', Buffer.from(JSON.stringify(b.header)));
      for (const [k, s] of this.sessions) if (s.uid === u.id && s.id !== ctx.session!.id) this.sessions.delete(k);
      this.store.audit('password.changed', { user: u.username, ip: ctx.ip });
      this.store.save();
      return J({ ok: true });
    }
    if (p === '/api/account/recovery' && m === 'POST') {
      const u = this.need(ctx, 'user');
      this.guard(ctx, 'account', 10);
      const b = await this.jsonBody(ctx);
      await this.userCheck(ctx, u, b.authKey, b.code, 'account');
      if (!this.kdfOk(b.rec?.kdf, 100_000) || !this.keyOk(b.rec?.auth) || !this.headerOk(b.header)) throw bad('dati non validi');
      u.rec = { kdf: b.rec.kdf, verifier: await makeVerifier(b.rec.auth) };
      this.store.writeVault(u.id, 'h', Buffer.from(JSON.stringify(b.header)));
      this.store.audit('recovery.changed', { user: u.username, ip: ctx.ip });
      this.store.save();
      return J({ ok: true });
    }
    if (p === '/api/account/totp/start' && m === 'POST') {
      const u = this.need(ctx);
      this.guard(ctx, 'account', 10);
      const b = await this.jsonBody(ctx);
      await this.userCheck(ctx, u, b.authKey, b.code, 'account');
      this.store.save();
      return J(this.newTicket({ purpose: 'totp', uid: u.id, username: u.username }));
    }
    if (p === '/api/account/totp/finish' && m === 'POST') {
      const u = this.need(ctx);
      const b = await this.jsonBody(ctx);
      const t = this.ticket(b.ticket, 'totp');
      if (t.uid !== u.id) throw bad('Procedura non valida.');
      const step = checkTotp(t.secret, b.code);
      if (step == null) throw bad('Codice non valido.', 'totp');
      u.totp = { secret: t.secret, last: step };
      this.tickets.delete(String(b.ticket));
      this.store.audit('totp.changed', { user: u.username, ip: ctx.ip });
      this.store.save();
      return J({ ok: true });
    }
    if (p === '/api/account/logout-all' && m === 'POST') {
      const u = this.need(ctx);
      this.endSessions(u.id);
      return J({ ok: true }, 200, { 'Set-Cookie': [`${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`] });
    }

    if (p === '/api/account/mail' && m === 'GET') {
      const u = this.need(ctx, 'user');
      return J({ available: !!st.smtp, mail: u.mail ? { enabled: u.mail.enabled, to: u.mail.to, day: u.mail.day, lastSent: u.mail.lastSent ?? null, lastError: u.mail.lastError ?? null, snapshotAt: u.mail.snapshotAt ?? null } : null });
    }
    if (p === '/api/account/mail' && m === 'PUT') {
      const u = this.need(ctx, 'user');
      const b = await this.jsonBody(ctx);
      const to = String(b.to || '').trim();
      const enabled = !!b.enabled;
      if (enabled && !validEmail(to)) throw bad('Indirizzo email non valido.');
      const day = Math.min(6, Math.max(0, Math.round(+b.day || 0)));
      const lang = ['it', 'en', 'fr', 'de', 'es'].includes(String(b.lang)) ? String(b.lang) : 'it';
      u.mail = { ...(u.mail || {}), enabled, to, day, lang };
      if (!enabled) { this.store.removeSnapshot(u.id); delete u.mail.snapshotAt; }
      this.store.audit('mail.settings', { user: u.username, ip: ctx.ip, detail: enabled ? 'on' : 'off' });
      this.store.save();
      return J({ ok: true });
    }
    if (p === '/api/account/snapshot' && m === 'PUT') {
      const u = this.need(ctx, 'user');
      if (!u.mail?.enabled) throw new HttpError(409, 'Email settimanale non attiva.');
      const b = await this.jsonBody(ctx, 128 * 1024);
      const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
      const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : null);
      const positions = (Array.isArray(b.positions) ? b.positions : []).slice(0, 300).map((x: any) => ({
        symbol: str(x?.symbol, 24), name: str(x?.name, 120) || '', qty: n(x?.qty), avg: n(x?.avg), price: n(x?.price), value: n(x?.value), currency: str(x?.currency, 4),
      }));
      const snap: Snapshot = { at: new Date().toISOString(), value: n(b.value), invested: n(b.invested), cash: n(b.cash), gain: n(b.gain), gainPct: n(b.gainPct), mwr: typeof b.mwr === 'number' ? b.mwr : null, positions };
      this.store.writeVault(u.id, 's', Buffer.from(JSON.stringify(snap)));
      u.mail.snapshotAt = snap.at;
      this.store.save();
      return J({ ok: true });
    }
    if (p === '/api/account/mail/test' && m === 'POST') {
      const u = this.need(ctx, 'user');
      this.guard(ctx, 'mailtest', 5);
      this.limiter.hit(`mailtest:${ctx.ip}`);
      try { await this.sendWeekly(u); } catch (e) { if (e instanceof HttpError) throw e; throw bad(`Invio non riuscito: ${(e as Error).message}`); }
      return J({ ok: true });
    }

    if (p === '/api/vault' && m === 'GET') {
      const u = this.need(ctx, 'user');
      const h = this.store.readVault(u.id, 'h');
      return J({ header: h ? JSON.parse(h.toString('utf8')) : null, version: u.vaultVersion });
    }
    if (p === '/api/vault/data' && m === 'GET') {
      const u = this.need(ctx, 'user');
      const d = this.store.readVault(u.id, 'd');
      if (!d) { res.writeHead(204, { 'Cache-Control': 'no-store', ETag: `"${u.vaultVersion}"` }); res.end(); return; }
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store', ETag: `"${u.vaultVersion}"`, 'Content-Length': d.length });
      res.end(d);
      return;
    }
    if (p === '/api/vault/data' && m === 'PUT') {
      const u = this.need(ctx, 'user');
      const want = String(req.headers['if-match'] || '').replace(/"/g, '');
      if (want !== String(u.vaultVersion)) { req.resume(); return J({ error: 'I dati sono stati modificati da un altro dispositivo.', code: 'conflict', version: u.vaultVersion }, 409); }
      const d = await this.body(req, this.cfg.maxVaultMb * 1024 * 1024);
      if (d.length < 28) throw bad('dati non validi');
      this.store.writeVault(u.id, 'd', d);
      u.vaultVersion++;
      this.store.save();
      return J({ version: u.vaultVersion });
    }

    if (p === '/api/proxy' && m === 'GET') {
      this.need(ctx);
      const target = proxyAllowed(url.searchParams.get('url') || '');
      if (!target) throw new HttpError(403, 'destinazione non consentita');
      let r;
      try { r = await getFollow(target, (x) => !!proxyAllowed(x.href)); }
      catch (e) { throw new HttpError(502, (e as Error).message); }
      res.writeHead(r.status === 200 ? 200 : 502, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Upstream-Status': String(r.status) });
      res.end(r.body);
      return;
    }
    if (p === '/api/markets/summary' && m === 'POST') {
      this.need(ctx, 'user');
      const b = await this.jsonBody(ctx);
      return J(await yahooSummary(Array.isArray(b.symbols) ? b.symbols.map(String) : []));
    }
    if (p === '/api/markets/yahoo' && m === 'POST') {
      this.need(ctx);
      const b = await this.jsonBody(ctx);
      try { return J(await yahooGet(String(b.path || ''))); }
      catch (e) { throw new HttpError(502, (e as Error).message); }
    }
    if (p === '/api/markets/detail' && m === 'POST') {
      this.need(ctx);
      const b = await this.jsonBody(ctx);
      try { return J(await yahooDetail(String(b.symbol || ''))); }
      catch (e) { throw new HttpError(502, (e as Error).message); }
    }
    if (p === '/api/translate/model' && m === 'GET') {
      this.need(ctx);
      const path = url.searchParams.get('path') || '';
      if (!modelPathOk(path)) throw new HttpError(403, 'file non consentito');
      let body: Buffer;
      try { body = await modelFile(path, join(this.store.dir, 'models')); }
      catch (e) { throw new HttpError(502, (e as Error).message); }
      res.writeHead(200, { 'Content-Type': path.endsWith('.json') ? 'application/json' : 'application/octet-stream', 'Cache-Control': 'private, max-age=86400', 'Content-Length': body.length });
      res.end(body);
      return;
    }
    if (p === '/api/translate/deepl' && m === 'POST') {
      this.need(ctx);
      this.guard(ctx, 'deepl', 600, 60 * 60_000);
      this.limiter.hit(`deepl:${ctx.ip}`);
      const b = await this.jsonBody(ctx, 256 * 1024);
      try { return J(await deeplCall(String(b.key || '').trim(), String(b.path || ''), b.body)); }
      catch (e) { throw new HttpError(502, (e as Error).message); }
    }
    if (p === '/api/ai' && m === 'POST') {
      const u = this.need(ctx, 'user');
      const b = await this.jsonBody(ctx, 1024 * 1024);
      const target = aiTarget(String(b.url || ''), this.cfg.aiHosts);
      if (!target) throw new HttpError(403, 'Servizio AI non consentito: l’amministratore può aggiungerlo con MAREA_AI_HOSTS.');
      if (this.limiter.count(`ai:${u.id}`, 3600_000) >= 200) throw new HttpError(429, 'Troppe richieste all’assistente: riprova fra qualche minuto.', 'rate');
      this.limiter.hit(`ai:${u.id}`);
      let up;
      try { up = await aiForward(target, b.method === 'GET' ? 'GET' : 'POST', b.headers && typeof b.headers === 'object' ? b.headers : {}, typeof b.body === 'string' ? b.body : null); }
      catch (e) { console.warn(`Servizio AI non raggiungibile (${target.url.host}): ${(e as Error).message}`); throw new HttpError(502, 'Servizio AI non raggiungibile.'); }
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no', 'X-Upstream-Status': String(up.res.statusCode || 502) });
      res.on('close', up.abort);
      up.res.on('error', () => res.end());
      up.res.pipe(res);
      return;
    }
    if (p === '/api/markets/feeds' && m === 'POST') {
      this.need(ctx, 'user');
      const b = await this.jsonBody(ctx);
      return J(await fetchFeeds(Array.isArray(b.urls) ? b.urls.map(String) : [], st.settings.allowCustomFeeds));
    }

    if (p.startsWith('/api/admin/')) {
      const admin = this.need(ctx, 'admin');
      if (p === '/api/admin/overview' && m === 'GET') {
        return J({
          users: st.users.map((u) => this.publicUser(u)),
          invites: st.invites.map((i) => ({ id: i.id, kind: i.kind, username: i.username, created: i.created, expires: i.expires })),
          settings: st.settings, audit: [...st.audit].reverse().slice(0, 200),
          info: { version: VERSION, dataDir: this.store.dir, tls: this.cfg.tls, publicUrl: this.cfg.publicUrl || null, trustProxy: this.cfg.trustProxy, lastBackup: st.lastBackup || null, backups: this.store.backups().slice(0, 30), sessions: this.sessions.size },
        });
      }
      if (p === '/api/admin/invites' && m === 'POST') {
        const b = await this.jsonBody(ctx);
        const username = String(b.username || '').trim().toLowerCase();
        if (!USERNAME.test(username)) throw bad('Nome utente: da 3 a 32 caratteri fra lettere minuscole, numeri, punto, trattino e trattino basso.');
        if (this.store.byName(username) || st.invites.some((i) => i.username === username && i.kind === 'invite')) throw new HttpError(409, 'Nome utente già in uso o già invitato.');
        const tok = urlToken();
        const hours = Math.min(168, Math.max(1, +b.hours || 72));
        st.invites.push({ id: newId(), hash: sha256(tok), kind: 'invite', username, created: new Date().toISOString(), expires: Date.now() + hours * 3600_000, by: admin.username });
        this.store.audit('invite.created', { user: admin.username, ip: ctx.ip, detail: username });
        this.store.save();
        return J({ url: `${this.base(ctx)}/#/invite/${tok}`, expires: Date.now() + hours * 3600_000 });
      }
      const di = /^\/api\/admin\/invites\/([a-f0-9]{24})$/.exec(p);
      if (di && m === 'DELETE') {
        st.invites = st.invites.filter((i) => i.id !== di[1]);
        this.store.save();
        return J({ ok: true });
      }
      const ua = /^\/api\/admin\/users\/([a-f0-9]{24})\/(disable|enable|logout|reset-totp|delete|unlock)$/.exec(p);
      if (ua && m === 'POST') {
        const u = this.store.user(ua[1]);
        if (!u) throw new HttpError(404, 'Utente non trovato.');
        if (u.id === admin.id && ua[2] !== 'logout') throw bad('Non puoi eseguire questa operazione sul tuo account.');
        const b = await this.jsonBody(ctx);
        if (ua[2] === 'reset-totp' || ua[2] === 'delete') {
          this.guard(ctx, 'stepup', 6);
          const step = checkTotp(admin.totp.secret, b.code, admin.totp.last);
          if (step == null) { this.failed(ctx, 'stepup'); throw new HttpError(401, 'Codice di verifica non valido.', 'totp'); }
          admin.totp.last = step;
        }
        let out: Record<string, unknown> = { ok: true };
        if (ua[2] === 'disable') { u.status = 'disabled'; this.endSessions(u.id); }
        if (ua[2] === 'enable') { u.status = 'active'; }
        if (ua[2] === 'unlock') { u.failed = 0; u.lockedUntil = 0; }
        if (ua[2] === 'logout') { this.endSessions(u.id); }
        if (ua[2] === 'reset-totp') {
          u.totp = { secret: newTotpSecret(), last: -1 };
          this.endSessions(u.id);
          const tok = urlToken();
          st.invites = st.invites.filter((i) => i.userId !== u.id);
          st.invites.push({ id: newId(), hash: sha256(tok), kind: 'reenroll', username: u.username, userId: u.id, created: new Date().toISOString(), expires: Date.now() + 72 * 3600_000, by: admin.username });
          out = { url: `${this.base(ctx)}/#/invite/${tok}`, expires: Date.now() + 72 * 3600_000 };
        }
        if (ua[2] === 'delete') {
          this.endSessions(u.id);
          this.store.removeVault(u.id);
          st.users = st.users.filter((x) => x.id !== u.id);
          st.invites = st.invites.filter((i) => i.userId !== u.id);
        }
        this.store.audit('admin.' + ua[2], { user: admin.username, ip: ctx.ip, detail: u.username });
        this.store.save();
        return J(out);
      }
      if (p === '/api/admin/settings' && m === 'PUT') {
        const b = await this.jsonBody(ctx);
        const s: Settings = {
          sessionIdleMin: Math.min(720, Math.max(5, Math.round(+b.sessionIdleMin || st.settings.sessionIdleMin))),
          sessionMaxHours: Math.min(720, Math.max(1, Math.round(+b.sessionMaxHours || st.settings.sessionMaxHours))),
          allowCustomFeeds: !!b.allowCustomFeeds,
          backupKeep: Math.min(365, Math.max(1, Math.round(+b.backupKeep || st.settings.backupKeep))),
        };
        st.settings = s;
        this.store.audit('admin.settings', { user: admin.username, ip: ctx.ip, detail: JSON.stringify(s) });
        this.store.save();
        return J(s);
      }
      if (p === '/api/admin/smtp' && m === 'GET') {
        const c = st.smtp;
        return J(c ? { host: c.host, port: c.port, security: c.security, user: c.user, from: c.from, hasPass: !!c.pass } : null);
      }
      if (p === '/api/admin/smtp' && m === 'PUT') {
        const b = await this.jsonBody(ctx);
        if (b.clear) { st.smtp = null; this.store.audit('admin.smtp', { user: admin.username, ip: ctx.ip, detail: 'off' }); this.store.save(); return J(null); }
        const host = String(b.host || '').trim();
        if (!/^[A-Za-z0-9.-]{1,253}$/.test(host)) throw bad('Server SMTP non valido.');
        const port = Math.round(+b.port);
        if (!(port > 0 && port < 65536)) throw bad('Porta non valida.');
        const security = (['tls', 'starttls', 'none'] as const).find((x) => x === b.security) ?? 'starttls';
        const from = String(b.from || '').trim();
        if (!validEmail((/<([^>]+)>/.exec(from)?.[1] ?? from))) throw bad('Mittente non valido.');
        const user = String(b.user || '').trim().slice(0, 254);
        const pass = typeof b.pass === 'string' && b.pass ? b.pass.slice(0, 512) : st.smtp?.pass ?? '';
        if (user && security === 'none') throw bad('Con utente e password serve TLS o STARTTLS.');
        st.smtp = { host, port, security, user, pass, from };
        this.store.audit('admin.smtp', { user: admin.username, ip: ctx.ip, detail: `${host}:${port}` });
        this.store.save();
        return J({ host, port, security, user, from, hasPass: !!pass });
      }
      if (p === '/api/admin/smtp/test' && m === 'POST') {
        const b = await this.jsonBody(ctx);
        if (!st.smtp) throw bad('Salva prima la configurazione.');
        const to = String(b.to || '').trim();
        if (!validEmail(to)) throw bad('Indirizzo email non valido.');
        try {
          await sendMail({ ...st.smtp, name: 'Marea' }, { to, subject: 'Marea · email di prova', text: 'La configurazione del server di posta funziona.',
            html: '<!doctype html><html><body style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#0f1b2d;padding:24px;"><p style="font-size:16px;font-weight:600;">Marea</p><p>La configurazione del server di posta funziona.</p></body></html>' });
        } catch (e) { throw bad(`Invio non riuscito: ${(e as Error).message}`); }
        this.store.audit('admin.smtp.test', { user: admin.username, ip: ctx.ip, detail: to });
        return J({ ok: true });
      }
      if (p === '/api/admin/backup' && m === 'POST') {
        const name = this.store.backup();
        this.store.audit('admin.backup', { user: admin.username, ip: ctx.ip, detail: name });
        this.store.save();
        return J({ ok: true, name });
      }
    }
    throw new HttpError(404, 'non trovato');
  }
}

export { HttpError, random };
