import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request } from 'node:https';
import { lookup as dnsLookup } from 'node:dns';
import { isIP } from 'node:net';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const PROXY_ALLOW: [string, RegExp][] = [
  ['query1.finance.yahoo.com', /^\//],
  ['query2.finance.yahoo.com', /^\//],
  ['www.borsaitaliana.it', /^\//],
  ['www.justetf.com', /^\/[a-z]{2}\/etf-profile\.html$/],
  ['api.github.com', /^\/repos\/Rotolino37\/marea\//],
];

export const FEED_HOSTS = new Set([
  'news.google.com', 'feeds.bloomberg.com', 'www.ft.com', 'feeds.content.dowjones.io', 'www.cnbc.com', 'www.economist.com',
  'finance.yahoo.com', 'www.ilsole24ore.com', 'www.handelsblatt.com', 'syndication.lesechos.fr', 'e00-expansion.uecdn.es',
]);

export function proxyAllowed(raw: string): URL | null {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return null;
  return PROXY_ALLOW.some(([h, p]) => u.hostname === h && p.test(u.pathname)) ? u : null;
}

export function privateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  const x = ip.toLowerCase();
  if (x.startsWith('::ffff:')) return privateAddress(x.slice(7));
  return x === '::' || x === '::1' || x.startsWith('fc') || x.startsWith('fd') || x.startsWith('fe8') || x.startsWith('fe9') || x.startsWith('fea') || x.startsWith('feb') || x.startsWith('ff') || x.startsWith('64:ff9b');
}

const safeLookup: typeof dnsLookup = ((host: string, opts: any, cb: any) => {
  dnsLookup(host, { ...opts, all: true }, (err, addrs: any) => {
    if (err) return cb(err);
    const list = (addrs as { address: string; family: number }[]).filter((a) => !privateAddress(a.address));
    if (!list.length) return cb(Object.assign(new Error('destinazione nella rete locale: non consentita'), { code: 'EPRIVATE' }));
    if (opts?.all) cb(null, list); else cb(null, list[0].address, list[0].family);
  });
}) as never;

export interface Got { status: number; type: string; body: Buffer; cookies: string[]; location?: string }

export function get(url: URL, { headers = {}, timeoutMs = 12_000, maxBytes = 5_000_000 }: { headers?: Record<string, string>; timeoutMs?: number; maxBytes?: number } = {}): Promise<Got> {
  return new Promise((ok, ko) => {
    if (isIP(url.hostname)) return ko(new Error('indirizzi IP non consentiti'));
    const req = request(url, { method: 'GET', lookup: safeLookup, headers: { 'User-Agent': UA, 'Accept-Language': 'it-IT,it;q=0.9,en;q=0.8', ...headers }, timeout: timeoutMs }, (res) => {
      const chunks: Buffer[] = []; let n = 0;
      res.on('data', (c: Buffer) => { n += c.length; if (n > maxBytes) { req.destroy(new Error('risposta troppo grande')); return; } chunks.push(c); });
      res.on('end', () => ok({ status: res.statusCode || 0, type: String(res.headers['content-type'] || ''), body: Buffer.concat(chunks), cookies: (res.headers['set-cookie'] || []).map((c) => c.split(';')[0]), location: res.headers.location }));
      res.on('error', ko);
    });
    req.on('timeout', () => req.destroy(new Error('tempo scaduto')));
    req.on('error', ko);
    req.end();
  });
}

export async function getFollow(url: URL, allow: (u: URL) => boolean, opts: Parameters<typeof get>[1] = {}): Promise<Got> {
  let cur = url;
  for (let i = 0; i < 4; i++) {
    const r = await get(cur, opts);
    if (r.status >= 300 && r.status < 400 && r.location) {
      const next = new URL(r.location, cur);
      if (next.protocol !== 'https:' || !allow(next)) throw new Error('reindirizzamento non consentito');
      cur = next; continue;
    }
    return r;
  }
  throw new Error('troppi reindirizzamenti');
}

let ySession: { cookies: string[]; crumb: string; at: number } | null = null;

async function crumb() {
  if (ySession && Date.now() - ySession.at < 6 * 3600_000) return ySession;
  const a = await get(new URL('https://fc.yahoo.com/'), { timeoutMs: 10_000 }).catch(() => null);
  const cookies = a?.cookies || [];
  const r = await get(new URL('https://query2.finance.yahoo.com/v1/test/getcrumb'), { headers: { Cookie: cookies.join('; ') } });
  const c = r.body.toString('utf8').trim();
  if (r.status !== 200 || !c || c.length > 40 || /[<{]/.test(c)) throw new Error('crumb non disponibile');
  ySession = { cookies, crumb: c, at: Date.now() };
  return ySession;
}

export async function yahooSummary(symbols: string[]) {
  const out: Record<string, unknown>[] = [];
  for (const [i, sym] of symbols.slice(0, 40).entries()) {
    if (!/^[A-Za-z0-9.=^-]{1,20}$/.test(sym)) { out.push({ symbol: sym, error: 'simbolo non valido' }); continue; }
    try {
      const s = await crumb();
      const u = new URL(`https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(sym)}?modules=financialData,price,summaryProfile&crumb=${encodeURIComponent(s.crumb)}`);
      const r = await get(u, { headers: { Cookie: s.cookies.join('; ') } });
      if (r.status === 401 || r.status === 403) { ySession = null; out.push({ symbol: sym, error: 'sessione scaduta' }); continue; }
      const j = JSON.parse(r.body.toString('utf8'));
      const q = j?.quoteSummary?.result?.[0] || {}, f = q.financialData || {}, p = q.price || {};
      out.push({
        symbol: sym, name: p.longName || p.shortName || null, currency: p.currency ?? null, marketCap: p.marketCap?.raw ?? null,
        key: f.recommendationKey ?? null, mean: f.recommendationMean?.raw ?? null, analysts: f.numberOfAnalystOpinions?.raw ?? null,
        target: f.targetMeanPrice?.raw ?? null, sector: q.summaryProfile?.sector ?? null, industry: q.summaryProfile?.industry ?? null,
      });
    } catch (e) { out.push({ symbol: sym, error: (e as Error).message }); }
    if (i % 5 === 4) await new Promise((r) => setTimeout(r, 150));
  }
  return out;
}

export async function yahooGet(path: string): Promise<unknown> {
  const ok = ['/v7/finance/quote?', '/v1/finance/screener/predefined/saved?', '/v1/finance/trending/'].some((p) => path.startsWith(p));
  if (!ok || path.includes('..') || path.length > 2000) throw new Error('percorso non consentito');
  for (let i = 0; i < 2; i++) {
    const s = await crumb();
    const r = await get(new URL(`https://query2.finance.yahoo.com${path}${path.includes('?') ? '&' : '?'}crumb=${encodeURIComponent(s.crumb)}`), { headers: { Cookie: s.cookies.join('; ') } });
    if (r.status === 401 || r.status === 403) { ySession = null; continue; }
    if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
    return JSON.parse(r.body.toString('utf8'));
  }
  throw new Error('sessione Yahoo non disponibile');
}

const DETAIL_FULL = 'price,summaryDetail,defaultKeyStatistics,financialData,assetProfile,recommendationTrend,calendarEvents,fundProfile,topHoldings,upgradeDowngradeHistory';
export async function yahooDetail(sym: string): Promise<unknown> {
  if (!/^[A-Za-z0-9.=^-]{1,24}$/.test(sym)) throw new Error('simbolo non valido');
  let last = 'dati non disponibili';
  for (const modules of [DETAIL_FULL, DETAIL_FULL, 'price,summaryDetail,defaultKeyStatistics']) {
    const s = await crumb();
    const r = await get(new URL(`https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(sym)}?modules=${modules}&crumb=${encodeURIComponent(s.crumb)}`), { headers: { Cookie: s.cookies.join('; ') } });
    if (r.status === 401 || r.status === 403) { ySession = null; last = 'sessione scaduta'; continue; }
    let j: any = null;
    try { j = JSON.parse(r.body.toString('utf8')); } catch {}
    const res = j?.quoteSummary?.result?.[0];
    if (res) return res;
    last = j?.quoteSummary?.error?.description || last;
  }
  throw new Error(last);
}

export function decodeFeed(body: Buffer, type: string): string {
  const label = /charset=["']?([\w-]+)/i.exec(type)?.[1] ?? /encoding=["']([\w-]+)["']/i.exec(body.subarray(0, 200).toString('latin1'))?.[1] ?? 'utf-8';
  try { return new TextDecoder(label).decode(body); } catch { return body.toString('utf8'); }
}

export async function fetchFeeds(urls: string[], allowCustom: boolean) {
  return Promise.all(urls.slice(0, 40).map(async (raw) => {
    let u: URL;
    try { u = new URL(raw); } catch { return { url: raw, error: 'indirizzo non valido' }; }
    if (u.protocol !== 'https:') return { url: raw, error: 'solo https' };
    const ok = (x: URL) => allowCustom || FEED_HOSTS.has(x.hostname);
    if (!ok(u)) return { url: raw, error: 'fonte non consentita dall\'amministratore' };
    try {
      const r = await getFollow(u, ok, { headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5' }, maxBytes: 2_000_000 });
      if (r.status < 200 || r.status >= 300) return { url: raw, error: `HTTP ${r.status}` };
      return { url: raw, body: decodeFeed(r.body, r.type) };
    } catch (e) { return { url: raw, error: (e as Error).message }; }
  }));
}

export const AI_HOSTS = new Set([
  'api.anthropic.com', 'api.openai.com', 'generativelanguage.googleapis.com', 'api.mistral.ai', 'openrouter.ai', 'api.groq.com', 'api.deepseek.com', 'api.x.ai',
  'api.cohere.ai', 'api.together.xyz', 'api.perplexity.ai', 'api.cerebras.ai', 'api.fireworks.ai', 'router.huggingface.co',
]);

export function aiTarget(raw: string, extra: string[]): { url: URL; trusted: boolean } | null {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (u.username || u.password) return null;
  if (extra.includes(u.host.toLowerCase())) return /^https?:$/.test(u.protocol) ? { url: u, trusted: true } : null;
  return u.protocol === 'https:' && (!u.port || u.port === '443') && AI_HOSTS.has(u.hostname) ? { url: u, trusted: false } : null;
}

const AI_HEADERS = new Set(['authorization', 'x-api-key', 'anthropic-version', 'content-type', 'http-referer', 'x-title']);
export function aiForward(target: { url: URL; trusted: boolean }, method: string, headers: Record<string, unknown>, body: string | null): Promise<{ res: IncomingMessage; abort: () => void }> {
  const h: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) if (AI_HEADERS.has(k.toLowerCase()) && typeof v === 'string' && v.length < 4096 && !/[\r\n]/.test(v)) h[k] = v;
  const payload = body ? Buffer.from(body) : null;
  if (payload) h['Content-Length'] = String(payload.length);
  return new Promise((ok, ko) => {
    const call = target.url.protocol === 'http:' ? httpRequest : request;
    const req = call(target.url, { method, headers: h, timeout: 180_000, ...(target.trusted ? {} : { lookup: safeLookup }) }, (res) => ok({ res, abort: () => req.destroy() }));
    req.on('timeout', () => req.destroy(new Error('tempo scaduto')));
    req.on('error', ko);
    if (payload) req.write(payload);
    req.end();
  });
}

const MODELS = 'https://storage.googleapis.com/bergamot-models-sandbox/';

export function modelPathOk(p: string) { return /^0\.3\.3\/(registry\.json|[a-z]{4}\/[A-Za-z0-9._-]{1,80})$/.test(p); }

export async function modelFile(p: string, dir: string): Promise<Buffer> {
  const { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } = await import('node:fs');
  const { dirname, join } = await import('node:path');
  const file = join(dir, p);
  if (existsSync(file)) return readFileSync(file);
  const r = await get(new URL(MODELS + p), { timeoutMs: 120_000, maxBytes: 80_000_000 });
  if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
  if (!p.endsWith('registry.json')) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file + '.tmp', r.body);
    renameSync(file + '.tmp', file);
  }
  return r.body;
}

export async function deeplCall(key: string, path: string, body: unknown): Promise<{ status: number; data: unknown }> {
  if (!/^[A-Za-z0-9-]{20,60}(:fx)?$/.test(key)) return { status: 403, data: null };
  if (path !== 'translate' && path !== 'usage') return { status: 400, data: null };
  const host = key.endsWith(':fx') ? 'api-free.deepl.com' : 'api.deepl.com';
  const payload = body ? Buffer.from(JSON.stringify(body)) : null;
  if (payload && payload.length > 128 * 1024) return { status: 413, data: null };
  const { request } = await import('node:https');
  return new Promise((ok, ko) => {
    const req = request({ host, path: `/v2/${path}`, method: payload ? 'POST' : 'GET', timeout: 20_000,
      headers: { Authorization: `DeepL-Auth-Key ${key}`, ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': payload.length } : {}) } }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => { let data: unknown = null; try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { data = null; } ok({ status: res.statusCode || 0, data }); });
    });
    req.on('timeout', () => req.destroy(new Error('tempo scaduto')));
    req.on('error', ko);
    if (payload) req.write(payload);
    req.end();
  });
}
