import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createServer, type Server } from 'node:http';
import { mkdtempSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { App } from '../server/app';
import { Store } from '../server/store';
import { loadConfig } from '../server/config';
import { totpAt, setupToken } from '../server/crypto';
import { privateAddress, proxyAllowed } from '../server/net';
import { derive, newAccount, newKdf, openKey } from '../src/lib/core/accountcrypto';
import { deltaOf, SseReader } from '../src/lib/assistant/providers';
import { decryptData, encryptData } from '../src/lib/core/vaultcrypto';

let ai: Server, aiHost = '', aiSeen: Record<string, unknown> = {};
let dir: string, server: Server, base: string, store: Store, app: App;
const jar = new Map<string, string>();

async function call(path: string, { body, method, who = 'a', headers = {}, raw }: { body?: unknown; method?: string; who?: string; headers?: Record<string, string>; raw?: Uint8Array } = {}) {
  const h: Record<string, string> = { 'X-Marea': '1', ...headers };
  if (jar.get(who)) h.Cookie = jar.get(who)!;
  if (body !== undefined) h['Content-Type'] = 'application/json';
  const r = await fetch(base + path, { method: method || (body !== undefined || raw ? 'POST' : 'GET'), headers: h, body: raw ? (raw as BodyInit) : body !== undefined ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie');
  if (sc) jar.set(who, sc.split(';')[0]);
  const type = r.headers.get('content-type') || '';
  return { status: r.status, data: type.includes('json') ? await r.json() : new Uint8Array(await r.arrayBuffer()), headers: r.headers };
}
const code = (secret: string, offset = 0) => totpAt(secret, Math.floor(Date.now() / 30_000) + offset);

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'marea-srv-'));
  ai = createServer((q, s) => {
    let body = '';
    q.on('data', (c) => (body += c)).on('end', () => {
      aiSeen = { path: q.url, headers: q.headers, body };
      if (q.url === '/v1/models') { s.writeHead(401, { 'Content-Type': 'application/json' }); s.end('{"error":{"message":"no"}}'); return; }
      s.writeHead(200, { 'Content-Type': 'text/event-stream' });
      s.write('data: {"choices":[{"delta":{"content":"Ciao "}}]}\n\n');
      setTimeout(() => s.end('data: {"choices":[{"delta":{"content":"Marco"}}]}\n\ndata: [DONE]\n\n'), 20);
    });
  });
  await new Promise<void>((ok) => ai.listen(0, '127.0.0.1', ok));
  aiHost = `localhost:${(ai.address() as { port: number }).port}`;
  const cfg = { ...loadConfig({ MAREA_DATA: dir, MAREA_TLS: 'off', MAREA_AI_HOSTS: aiHost, MAREA_STATIC: join(dir, 'nope') } as NodeJS.ProcessEnv) };
  store = new Store(cfg.dataDir);
  store.init();
  app = new App(cfg, store);
  app.init();
  store.ensureSetupToken(setupToken, 'http://localhost');
  server = createServer((q, s) => app.handle(q, s, false));
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  base = `http://localhost:${(server.address() as { port: number }).port}`;
});
afterAll(() => { server?.close(); ai?.close(); });

const setupCode = () => /Codice:\s*(\S+)/.exec(readFileSync(join(dir, 'setup.txt'), 'utf8'))![1];
let recoveryCode = '', userDek: Uint8Array;
let adminSecret = '', userSecret = '', adminPass = 'amministratore-sicuro-2026', userPass = 'una frase lunga per marco';

describe('server', () => {
  it('prima della configurazione blocca tutto tranne lo stato', async () => {
    expect((await call('/api/status')).data.setup).toBe(true);
    expect((await call('/api/login', { body: { username: 'x', authKey: 'x', code: '1' } })).status).toBe(409);
    expect((await call('/api/vault')).status).toBe(409);
    expect(existsSync(join(dir, 'setup.txt'))).toBe(true);
  });

  it('rifiuta un codice di configurazione sbagliato', async () => {
    const r = await call('/api/setup/start', { body: { token: 'AAAAAA-BBBBBB-CCCCCC-DDDDDD', username: 'admin' } });
    expect(r.status).toBe(401);
  });

  it('crea l’amministratore solo con un codice TOTP valido', async () => {
    const tok = setupCode();
    const s = await call('/api/setup/start', { body: { token: tok, username: 'Admin' } });
    expect(s.status).toBe(200);
    adminSecret = s.data.secret;
    expect(s.data.otpauth).toContain('Marea%3Aadmin');
    const kdf = newKdf(300_000);
    const d = await derive(adminPass, kdf);
    const wrong = await call('/api/setup/finish', { body: { token: tok, ticket: s.data.ticket, kdf, authKey: d.auth, code: '000000' } });
    expect(wrong.status).toBe(400);
    const ok = await call('/api/setup/finish', { body: { token: tok, ticket: s.data.ticket, kdf, authKey: d.auth, code: code(adminSecret) } });
    expect(ok.status).toBe(200);
    expect(ok.data.role).toBe('admin');
    expect(existsSync(join(dir, 'setup.txt'))).toBe(false);
    expect((await call('/api/setup/start', { body: { token: tok, username: 'x' } })).status).toBe(409);
  });

  it('l’amministratore non accede ai portafogli', async () => {
    expect((await call('/api/vault')).status).toBe(403);
    expect((await call('/api/admin/overview')).data.users).toHaveLength(1);
  });

  let inviteUrl = '';
  it('invito, password scelta nel browser, TOTP, codice di recupero', async () => {
    const i = await call('/api/admin/invites', { body: { username: 'marco' } });
    expect(i.status).toBe(200);
    inviteUrl = i.data.url;
    const token = inviteUrl.split('/#/invite/')[1];
    const info = await call('/api/invite/info', { who: 'u', body: { token } });
    expect(info.data).toMatchObject({ kind: 'invite', username: 'marco' });
    const st = await call('/api/invite/start', { who: 'u', body: { token } });
    userSecret = st.data.secret;
    const acc = await newAccount(userPass);
    recoveryCode = acc.recovery; userDek = acc.dek;
    const fin = await call('/api/invite/finish', { who: 'u', body: { token, ticket: st.data.ticket, code: code(userSecret), kdf: acc.kdf, authKey: acc.authKey, rec: acc.rec, header: acc.header } });
    expect(fin.status).toBe(200);
    expect((await call('/api/invite/info', { who: 'x', body: { token } })).status).toBe(404);
    expect((await call('/api/vault/data', { who: 'u' })).status).toBe(204);
    const blob = await encryptData(acc.dek, new TextEncoder().encode('SQLite format 3\0 finto'));
    const put = await call('/api/vault/data', { who: 'u', method: 'PUT', raw: blob, headers: { 'Content-Type': 'application/octet-stream', 'If-Match': '"0"' } });
    expect(put.data.version).toBe(1);
    const stale = await call('/api/vault/data', { who: 'u', method: 'PUT', raw: blob, headers: { 'Content-Type': 'application/octet-stream', 'If-Match': '"0"' } });
    expect(stale.status).toBe(409);
    const got = await call('/api/vault/data', { who: 'u' });
    expect(new TextDecoder().decode(await decryptData(acc.dek, got.data as Uint8Array))).toContain('finto');
  });

  it('login: password e codice insieme, niente riuso del codice', async () => {
    const pre = await call('/api/prelogin', { who: 'l', body: { username: 'marco' } });
    const d = await derive(userPass, pre.data.kdf);
    const c = code(userSecret, 1);
    const ok = await call('/api/login', { who: 'l', body: { username: 'marco', authKey: d.auth, code: c } });
    expect(ok.status).toBe(200);
    const again = await call('/api/login', { who: 'l2', body: { username: 'marco', authKey: d.auth, code: c } });
    expect(again.status).toBe(401);
    const v = await call('/api/vault', { who: 'l' });
    expect(await openKey(d.kek, v.data.header.pw)).not.toBeNull();
    const badPw = await derive('password-sbagliata-123', pre.data.kdf);
    expect((await call('/api/login', { who: 'l3', body: { username: 'marco', authKey: badPw.auth, code: code(userSecret) } })).status).toBe(401);
  });

  it('password dimenticata: codice di recupero + TOTP, la chiave dati resta la stessa', async () => {
    const { normalizeRecovery } = await import('../src/lib/core/vaultcrypto');
    const { rewrapPassword } = await import('../src/lib/core/accountcrypto');
    const realNow = Date.now.bind(Date);
    const spy = vi.spyOn(Date, 'now').mockImplementation(() => realNow() + 90_000);
    const pre = await call('/api/recover/prelogin', { who: 'r', body: { username: 'marco' } });
    const rc = await derive(normalizeRecovery(recoveryCode.toLowerCase()), pre.data.kdf);
    const st = await call('/api/recover/start', { who: 'r', body: { username: 'marco', recAuth: rc.auth, code: code(userSecret) } });
    expect(st.status).toBe(200);
    const dek = await openKey(rc.kek, st.data.header.rec);
    expect(Buffer.from(dek!).equals(Buffer.from(userDek))).toBe(true);
    userPass = 'nuova frase ancora più lunga';
    const w = await rewrapPassword(dek!, st.data.header, userPass);
    expect((await call('/api/recover/finish', { who: 'r', body: { ticket: st.data.ticket, kdf: w.kdf, authKey: w.authKey, header: w.header } })).status).toBe(200);
    expect((await call('/api/vault', { who: 'l' })).status).toBe(401);
    expect((await call('/api/vault', { who: 'r' })).status).toBe(200);
    spy.mockRestore();
  });

  it('utente sconosciuto: stessa risposta e parametri plausibili', async () => {
    const a = await call('/api/prelogin', { who: 'z', body: { username: 'nessuno' } });
    const b = await call('/api/prelogin', { who: 'z', body: { username: 'nessuno' } });
    expect(a.data.kdf).toEqual(b.data.kdf);
    expect(a.data.kdf.iter).toBe(600_000);
  });

  it('protezione CSRF e destinazioni del proxy', async () => {
    const r = await fetch(base + '/api/logout', { method: 'POST', headers: { Cookie: jar.get('r')! } });
    expect(r.status).toBe(403);
    const o = await fetch(base + '/api/logout', { method: 'POST', headers: { Cookie: jar.get('r')!, 'X-Marea': '1', Origin: 'https://evil.example' } });
    expect(o.status).toBe(403);
    expect((await call('/api/proxy?url=' + encodeURIComponent('https://169.254.169.254/latest'), { who: 'r' })).status).toBe(403);
    expect(proxyAllowed('https://query1.finance.yahoo.com/v8/finance/chart/AAPL')).not.toBeNull();
    expect(proxyAllowed('http://query1.finance.yahoo.com/x')).toBeNull();
    expect(proxyAllowed('https://api.github.com/repos/other/repo/releases')).toBeNull();
    expect(privateAddress('10.1.2.3') && privateAddress('192.168.1.5') && privateAddress('::1') && privateAddress('::ffff:127.0.0.1')).toBe(true);
    expect(privateAddress('8.8.8.8')).toBe(false);
  });

  it('assistente: solo servizi ammessi, risposta in streaming, stato e intestazioni', async () => {
    expect((await call('/api/ai', { body: { url: 'https://evil.example/v1/chat/completions', method: 'POST', headers: {}, body: '{}' }, who: 'r' })).status).toBe(403);
    expect((await call('/api/ai', { body: { url: 'http://api.openai.com/v1/models', method: 'GET', headers: {} }, who: 'r' })).status).toBe(403);
    expect((await call('/api/ai', { body: { url: `http://${aiHost}/v1/models`, method: 'GET', headers: {} }, who: 'nessuno' })).status).toBe(401);
    const denied = await call('/api/ai', { body: { url: `http://${aiHost}/v1/models`, method: 'GET', headers: {} }, who: 'r' });
    expect([denied.status, denied.headers.get('x-upstream-status')]).toEqual([200, '401']);
    const r = await call('/api/ai', { body: { url: `http://${aiHost}/v1/chat/completions`, method: 'POST', headers: { Authorization: 'Bearer k', Cookie: 'x=1' }, body: '{"model":"m"}' }, who: 'r' });
    const sse = new SseReader();
    expect(sse.push(new TextDecoder().decode(r.data as Uint8Array)).map((x) => deltaOf('openai', x)).join('')).toBe('Ciao Marco');
    const seen = aiSeen.headers as Record<string, string>;
    expect([seen.authorization, seen.cookie, aiSeen.body]).toEqual(['Bearer k', undefined, '{"model":"m"}']);
  });

  it('accesso in chiaro dalla rete rifiutato', async () => {
    const { request } = await import('node:http');
    const port = (server.address() as { port: number }).port;
    const status = await new Promise<number>((ok) => request({ host: '127.0.0.1', port, path: '/api/status', headers: { Host: 'marea.lan:8080' } }, (r) => { r.resume(); ok(r.statusCode || 0); }).end());
    expect(status).toBe(403);
  });

  it('azzeramento 2FA e eliminazione richiedono il codice dell’amministratore', async () => {
    const users = (await call('/api/admin/overview')).data.users;
    const marco = users.find((u: { username: string }) => u.username === 'marco');
    expect((await call(`/api/admin/users/${marco.id}/delete`, { body: { code: '123456' } })).status).toBe(401);
    const r = await call(`/api/admin/users/${marco.id}/reset-totp`, { body: { code: code(adminSecret, 1) } });
    expect(r.status).toBe(200);
    expect(r.data.url).toContain('#/invite/');
    const pre = await call('/api/prelogin', { who: 'q', body: { username: 'marco' } });
    const d = await derive(userPass, pre.data.kdf);
    expect((await call('/api/login', { who: 'q', body: { username: 'marco', authKey: d.auth, code: code(userSecret) } })).status).toBe(401);
  });

  it('sul disco nulla è in chiaro', async () => {
    const files = [join(dir, 'state.enc'), ...readdirSync(join(dir, 'vaults')).map((f) => join(dir, 'vaults', f))];
    for (const f of files) {
      const s = readFileSync(f).toString('latin1');
      expect(s.startsWith('MAREA1')).toBe(true);
      expect(s).not.toContain('marco');
      expect(s).not.toContain('admin');
    }
  });
});
