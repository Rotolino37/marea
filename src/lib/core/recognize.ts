import { posterior, type Signal } from './evidence';
import { norm } from './parse';

export interface Known { symbol: string; isin: string | null; name: string; fund: string | null }

export const KNOWN_ALIASES: Record<string, Known> = {
  'xtra usa usd 1c ac': { symbol: 'XD9U.MI', isin: 'IE00BJ0KDR00', name: 'Xtrackers MSCI USA UCITS ETF 1C', fund: 'USD' },
  'xtr sto e 600 1cc': { symbol: 'XSX6.MI', isin: 'LU0328475792', name: 'Xtrackers Stoxx Europe 600 UCITS ETF 1C', fund: 'EUR' },
  'xtr msci em mkt cl1': { symbol: 'XMME.MI', isin: 'IE00BTJRMP35', name: 'Xtrackers MSCI Emerging Markets UCITS ETF 1C', fund: 'USD' },
  'xtr msci usd 1c acc': { symbol: 'XMME.MI', isin: 'IE00BTJRMP35', name: 'Xtrackers MSCI Emerging Markets UCITS ETF 1C', fund: 'USD' },
  'xtr msci eur 1cc': { symbol: 'XMEU.MI', isin: 'LU0274209237', name: 'Xtrackers MSCI Europe UCITS ETF 1C', fund: 'EUR' },
  'ishs msci nh am usd': { symbol: 'INAA.MI', isin: 'IE00B14X4M10', name: 'iShares MSCI North America UCITS ETF USD (Dist)', fund: 'USD' },
  'ish msci ex jap usd': { symbol: 'SPXJ.MI', isin: 'IE00B52MJD48', name: 'iShares MSCI Pacific ex-Japan UCITS ETF USD (Dist)', fund: 'USD' },
  'etf msci giappone': { symbol: 'IJPN.MI', isin: 'IE00B02KXH56', name: 'iShares MSCI Japan UCITS ETF USD (Dist)', fund: 'USD' },
  'ishs cr wd usd ac': { symbol: 'SWDA.MI', isin: 'IE00B4L5Y983', name: 'iShares Core MSCI World UCITS ETF USD (Acc)', fund: 'USD' },
  'l g artifi usd acc': { symbol: 'AIAI.MI', isin: 'IE00BK5BCD43', name: 'L&G Artificial Intelligence UCITS ETF', fund: 'USD' },
  'ishs aut etf usd ac': { symbol: 'RBOT.MI', isin: null, name: 'iShares Automation & Robotics UCITS ETF USD (Acc)', fund: 'USD' },
  'van corp bd eur acc': { symbol: 'VECA.MI', isin: null, name: 'Vanguard EUR Corporate Bond UCITS ETF (Acc)', fund: 'EUR' },
  'xtr2 egb 1cc': { symbol: 'XGLE.MI', isin: 'LU0290355717', name: 'Xtrackers II Eurozone Government Bond UCITS ETF 1C', fund: 'EUR' },
  'ishs msci em usd ac': { symbol: 'SEMA.MI', isin: 'IE00B4L5YC18', name: 'iShares MSCI EM UCITS ETF USD (Acc)', fund: 'USD' },
  'ish msci glb usd ac': { symbol: 'SEME.MI', isin: null, name: 'iShares MSCI Global Semiconductors UCITS ETF USD Acc', fund: 'USD' },
  'ishs msci ac usd ac': { symbol: 'ISAC.MI', isin: 'IE00B6R52259', name: 'iShares MSCI ACWI UCITS ETF USD (Acc)', fund: 'USD' },
  'ish dvcmsp t': { symbol: 'EXXY.MI', isin: 'DE000A0H0728', name: 'iShares Diversified Commodity Swap UCITS ETF (DE)', fund: 'USD' },
  'finecobank': { symbol: 'FBK.MI', isin: 'IT0000072170', name: 'FinecoBank Banca Fineco S.p.A.', fund: null },
};

export function knownAlias(alias: string): Known | null { return KNOWN_ALIASES[norm(alias)] || null; }

interface Issuer { name: string; bank: RegExp; inName: RegExp }

const ISSUERS: Issuer[] = [
  { name: 'Xtrackers', bank: /^(xtr\d?|xtra|xtrk|xtrackers|dbx|dbxt)$/, inName: /\b(xtrackers|xtr|x trackers|db x|dbx)\b/ },
  { name: 'iShares', bank: /^(ish|ishs|ishr|isha|ishares)$/, inName: /\b(ishares|ish\w*)\b/ },
  { name: 'Vanguard', bank: /^(van|vang|vngd|vanguard)$/, inName: /\bvanguard\b/ },
  { name: 'Amundi', bank: /^(amu|amun|amundi|lyx|lyxor)$/, inName: /\b(amundi|lyxor|multi units|mul|ais)\b/ },
  { name: 'Invesco', bank: /^(inv|invs|invesco)$/, inName: /\binvesco/ },
  { name: 'SPDR', bank: /^(spdr|ssga)$/, inName: /\b(spdr|state street|ssga)\b/ },
  { name: 'WisdomTree', bank: /^(wt|wtree|wisdomtree)$/, inName: /\b(wisdomtree|wt)\b/ },
  { name: 'L&G', bank: /^(lg|l&g)$/, inName: /(l&g|\bl g\b|legal (& |and )?general|\blgim\b)/ },
  { name: 'HSBC', bank: /^hsbc$/, inName: /\bhsbc\b/ },
  { name: 'UBS', bank: /^(ubs|ubsetf)$/, inName: /\bubs/ },
  { name: 'BNP Paribas', bank: /^(bnp|bnpp)$/, inName: /\bbnp/ },
  { name: 'VanEck', bank: /^(vaneck|vnk)$/, inName: /\bvaneck\b/ },
  { name: 'JPMorgan', bank: /^(jpm|jpmorgan)$/, inName: /\b(jpm|jpmorgan|j p morgan)/ },
  { name: 'Franklin', bank: /^(frk|franklin)$/, inName: /\bfranklin\b/ },
  { name: 'Global X', bank: /^(glx|globalx)$/, inName: /\bglobal x\b/ },
  { name: 'Fidelity', bank: /^(fid|fidelity)$/, inName: /\bfidelity\b/ },
];

const TERMS: Record<string, string> = {
  sto: 'Stoxx', stoxx: 'Stoxx', stx: 'Stoxx', em: 'Emerging Markets', emg: 'Emerging Markets', emerg: 'Emerging Markets', emerging: 'Emerging Markets',
  giappone: 'Japan', giap: 'Japan', jap: 'Japan', jpn: 'Japan', japan: 'Japan', giapp: 'Japan',
  usa: 'USA', wd: 'World', wld: 'World', wrld: 'World', world: 'World', mondo: 'World', cr: 'Core', core: 'Core', glb: 'Global', gbl: 'Global',
  aut: 'Automation', autom: 'Automation', artifi: 'Artificial Intelligence', artif: 'Artificial Intelligence', corp: 'Corporate', bd: 'Bond', bnd: 'Bond',
  bond: 'Bond', obbl: 'Bond', egb: 'Eurozone Government Bond', gov: 'Government', govt: 'Government', infl: 'Inflation', smcap: 'Small Cap',
  smallcap: 'Small Cap', div: 'Dividend', divid: 'Dividend', hy: 'High Yield', sp: 'S&P', sp500: 'S&P 500', nasd: 'Nasdaq', ndx: 'Nasdaq 100',
  nasdaq: 'Nasdaq', pac: 'Pacific', pacif: 'Pacific', pacific: 'Pacific', dev: 'Developed', devel: 'Developed', germania: 'Germany', italia: 'Italy',
  francia: 'France', spagna: 'Spain', svizzera: 'Switzerland', cina: 'China', china: 'China', india: 'India', hlth: 'Health Care', health: 'Health Care',
  sanita: 'Health Care', tech: 'Technology', semic: 'Semiconductor', semicond: 'Semiconductor', clean: 'Clean Energy', gold: 'Gold', oro: 'Gold',
  argento: 'Silver', comm: 'Commodity', commod: 'Commodity', mom: 'Momentum', qual: 'Quality', eqw: 'Equal Weight', ftse: 'FTSE', mib: 'MIB',
  msci: 'MSCI', acwi: 'ACWI', imi: 'IMI', esg: 'ESG', sri: 'SRI',
};

const SKIP = new Set(['mkt', 'mkts', 'markets']);

const GEO = new Set(['USA', 'World', 'Europe', 'Japan', 'Emerging Markets', 'ACWI', 'North America', 'Pacific', 'EMU', 'China', 'India', 'UK', 'Germany', 'Italy', 'France', 'Spain', 'Switzerland', 'Korea', 'Taiwan', 'Brazil', 'Canada', 'Australia']);

const GENERIC = new Set(['ucits', 'etf', 'etfs', 'fund', 'acc', 'dist', 'usd', 'eur', 'gbp', 'chf', 'plc', 'inc', 'ord', 'msci', 'ftse', 'index', 'idx', 'shs', 'share', 'shares',
  'class', 'public', 'limited', 'company', 'trust', 'units', 'unit', 'the', 'and', 'ucit', 'uci', 'uc', 'spa', 's', 'p', 'a', 'sa', 'ag', 'nv', 'se', 'group', 'holding', 'holdings', 'iii', 'ii', 'iv', 'v', 'vi', 'vii', 'ie', 'lu', 'de', 'r', 'i', 'c', 'd', 'n', 'x']);

const NOISE = new Set(['1c', '1cc', '1d', '2c', '2d', '3c', '4c', '5c', '1', 'cl1', 'cl', 'acc', 'ac', 'a', 'c', 'd', 'dist', 'dis', 'usd', 'gbp', 'chf', 'jpy',
  'ucits', 'etf', 'etc', 't', 'h', 'hdg', 'hedged', 'qta', 'val', 'nom', 'cap', 'inc', 'spa', 'plc', 'sa', 'ag', 'nv', 'ord', 'az']);

export interface Concept { raw: string[]; words: string[]; text: string }
export interface Expanded { issuer: string | null; concepts: Concept[]; words: string[]; raw: string[]; queries: string[] }

export function tokens(s: string): string[] {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' & ').split(/[^a-z0-9&]+/).filter((x) => x && x !== '&');
}

const issuerOf = (w: string) => ISSUERS.find((i) => i.bank.test(w)) || null;

export function expandAlias(alias: string): Expanded {
  const src = alias.replace(/\bqta[\s\S]*$/i, '').replace(/\bl\s*&\s*g\b/i, 'lg');
  const tk = tokens(src);
  let issuer: Issuer | null = null;
  const concepts: Concept[] = [];
  const push = (raw: string[], text: string) => concepts.push({ raw, words: tokens(text), text: TERMS[text.toLowerCase()] ? text : /^[a-z]/.test(text) ? text[0].toUpperCase() + text.slice(1) : text });
  for (let i = 0; i < tk.length; i++) {
    const w = tk[i], prev = tk[i - 1], next = tk[i + 1];
    if (!issuer && i < 2) { const hit = issuerOf(w); if (hit) { issuer = hit; continue; } }
    if ((w === 'nh' || w === 'n' || w === 'nord' || w === 'north') && (next === 'am' || next === 'amer' || next === 'america')) { push([w, next], 'North America'); i++; continue; }
    if (w === 'ex' && next) { push([w, next], 'ex ' + (TERMS[next] ?? next)); i++; continue; }
    if (w === 'e' && (prev === 'sto' || prev === 'stoxx' || prev === 'euro')) { push([], 'Europe'); continue; }
    if (w === 'eur' || w === 'euro') {
      if (prev === 'msci' || prev === 'sto' || prev === 'stoxx' || prev === 'ftse') push([w], 'Europe');
      continue;
    }
    if (w === 'ac' && prev === 'msci') { push([w], 'ACWI'); continue; }
    if (w === 'am' && prev === 'msci') { push([w], 'America'); continue; }
    if (NOISE.has(w) || SKIP.has(w) || /^\d+c+$/.test(w)) continue;
    push([w], TERMS[w] ?? w);
  }
  const words = concepts.map((c) => c.text);
  const body = words.join(' ');
  const iss = issuer?.name ?? null;
  const family = /\b(MSCI|FTSE|S&P|Stoxx|Nasdaq|Dow|Bloomberg|Markit|Solactive|Euro)\b/i.test(body);
  const geo = words.findIndex((w) => GEO.has(w));
  const qs: string[] = [];
  if (!family && geo >= 0) { const w2 = [...words]; w2.splice(geo, 0, 'MSCI'); qs.push([iss, ...w2].filter(Boolean).join(' ')); }
  qs.push(iss ? `${iss} ${body}` : body);
  if (words.some((w) => /^ex /i.test(w))) qs.push([iss, ...words.map((w) => (/^ex /i.test(w) ? 'Pacific ' + w.replace(/^ex/i, 'ex') : w))].filter(Boolean).join(' '));
  qs.push(body, concepts.flatMap((c) => c.raw).join(' '));
  for (let n = words.length - 1; n >= 1; n--) qs.push([iss, ...words.slice(0, n)].filter(Boolean).join(' '));
  if (iss) qs.push(iss);
  const seen = new Set<string>();
  const queries = qs.map((x) => x.replace(/\s+/g, ' ').trim()).filter((x) => { const k = x.toLowerCase(); if (x.length < 3 || seen.has(k)) return false; seen.add(k); return true; });
  return { issuer: iss, concepts, words, raw: concepts.flatMap((c) => c.raw), queries };
}

function abbreviates(raw: string, nt: string[]): boolean {
  if (raw.length < 3) return false;
  for (let i = 0; i < nt.length; i++) {
    if (nt[i][0] !== raw[0]) continue;
    const s = nt.slice(i, i + 4).join(' ');
    let k = 0;
    for (let j = 0; j < s.length && k < raw.length; j++) if (s[j] === raw[k]) k++;
    if (k === raw.length) return true;
  }
  return false;
}

const wordHit = (w: string, nt: string[]) => nt.some((x) => x === w || (w.length >= 3 && x.startsWith(w)) || (x.length >= 3 && w.startsWith(x)));

function conceptHit(c: Concept, nt: string[]): number {
  if (c.raw.length && c.raw.every((r) => r.length >= 2 && nt.includes(r))) return 1;
  const hits = c.words.filter((w) => wordHit(w, nt)).length;
  if (c.words.length && hits === c.words.length) return 1;
  if (c.words.length >= 2 && nt.includes(c.words.map((w) => w[0]).join(''))) return 1;
  if (c.raw.length === 1 && c.raw[0].length >= 3 && (nt.some((x) => x.startsWith(c.raw[0])) || abbreviates(c.raw[0], nt))) return 1;
  return c.words.length ? (hits / c.words.length) * 0.5 : 0;
}

export interface NameFit { coverage: number; issuerOk: boolean; score: number }

export function nameFit(e: Expanded, name: string): NameFit {
  const nt = tokens(name);
  const lower = ' ' + nt.join(' ') + ' ';
  const coverage = e.concepts.length ? e.concepts.reduce((a, c) => a + conceptHit(c, nt), 0) / e.concepts.length : nt.length ? 1 : 0;
  const issuer = e.issuer ? ISSUERS.find((i) => i.name === e.issuer)! : null;
  const issuerOk = issuer ? issuer.inName.test(lower) || issuer.inName.test(name.toLowerCase()) : true;
  const known = (x: string) => GENERIC.has(x) || x.length <= 2 || /^\d/.test(x) || ISSUERS.some((i) => i.inName.test(' ' + x + ' '))
    || e.concepts.some((c) => c.raw.includes(x) || c.words.some((w) => x === w || (w.length >= 3 && x.startsWith(w)) || (x.length >= 3 && w.startsWith(x))));
  const extra = nt.filter((x) => !known(x)).length;
  const score = coverage * 0.8 + (issuer ? (issuerOk ? 0.2 : -0.4) : 0.1) - Math.min(0.3, extra * 0.06);
  return { coverage, issuerOk, score };
}

export const nameScore = (e: Expanded, name: string) => nameFit(e, name).score;

export function fundKey(name: string): string {
  return tokens(name).filter((x) => !GENERIC.has(x) && !/^\d+[a-z]?$/.test(x)).join(' ');
}

export function sameFund(a: string, b: string): boolean {
  const x = new Set(fundKey(a).split(' ').filter(Boolean)), y = new Set(fundKey(b).split(' ').filter(Boolean));
  if (!x.size || !y.size) return false;
  const inter = [...x].filter((w) => y.has(w)).length;
  return inter / Math.max(x.size, y.size) >= 0.8;
}

export interface TradePoint { date: string; qty: number; amount: number; side: 'buy' | 'sell'; fee: number | null; price: number | null }
export interface Bar { d: string; o: number; h: number; l: number; c: number; v?: number }
export interface Check { matched: number; total: number; missing: number; avgDev: number; shift: number; feeFit: number }

export function maxFee(amount: number): number { return Math.min(30, Math.max(4.5, amount * 0.013)); }

export function priceRange(t: TradePoint): [number, number] {
  if (t.price && t.price > 0) return [t.price * 0.998, t.price * 1.002];
  const g = t.amount / t.qty;
  if (t.fee != null && t.fee >= 0) {
    const n = t.side === 'buy' ? (t.amount - t.fee) / t.qty : (t.amount + t.fee) / t.qty;
    return [Math.min(g, n) * 0.999, Math.max(g, n) * 1.001];
  }
  const f = maxFee(t.amount) / t.qty;
  return t.side === 'buy' ? [g - f, g * 1.0005] : [g * 0.9995, g + f];
}

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const holidayCache = new Map<number, Set<string>>();
function holidays(y: number): Set<string> {
  let h = holidayCache.get(y);
  if (!h) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    const hh = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - hh - k) % 7, m = Math.floor((a + 11 * hh + 22 * l) / 451);
    const easter = Date.UTC(y, Math.floor((hh + l - 7 * m + 114) / 31) - 1, ((hh + l - 7 * m + 114) % 31) + 1);
    h = new Set([`${y}-01-01`, iso(new Date(easter - 2 * 864e5)), iso(new Date(easter + 864e5)), `${y}-05-01`, `${y}-12-25`, `${y}-12-26`]);
    holidayCache.set(y, h);
  }
  return h;
}

export function businessDaysBack(date: string, n: number): string {
  let d = new Date(date + 'T00:00:00Z');
  let left = n;
  while (left > 0) {
    d = new Date(d.getTime() - 864e5);
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6 && !holidays(d.getUTCFullYear()).has(iso(d))) left--;
  }
  return iso(d);
}

const placeholder = (b: Bar) => b.v === 0 && b.o === b.h && b.h === b.l && b.l === b.c;

export interface CheckOpts { splits?: { date: string; ratio: number }[]; fx?: (d: string) => number | null; closesOnly?: boolean; shifts?: number[] }

export function checkTrades(trades: TradePoint[], bars: Bar[], opts: CheckOpts = {}): Check {
  const splits = opts.splits || [];
  const none: Check = { matched: 0, total: trades.length, missing: trades.length, avgDev: 1, shift: 0, feeFit: 0 };
  const real = bars.filter((b) => !placeholder(b));
  if (!real.length) return none;
  const byDate = new Map(real.map((b, i) => [b.d, i]));
  let best: Check | null = null;
  for (const shift of opts.shifts?.length ? opts.shifts : [0, 1, 2, 3]) {
    let matched = 0, dev = 0, n = 0, missing = 0;
    const feeIv: [number, number][] = [];
    for (const t of trades) {
      const target = shift ? businessDaysBack(t.date, shift) : t.date;
      const i = byDate.get(target);
      if (i == null) { missing++; continue; }
      const b = real[i];
      const k = splits.filter((s) => s.date > target).reduce((a, s) => a * s.ratio, 1);
      const fx = opts.fx ? opts.fx(b.d) : 1;
      if (!fx) { missing++; continue; }
      const [lo0, hi0] = priceRange(t);
      const lo = (lo0 * k) / fx, hi = (hi0 * k) / fx;
      const flat = opts.closesOnly || b.h - b.l <= b.c * 1e-4;
      const tol = (opts.fx ? 0.007 : 0) + (opts.closesOnly ? 0.02 : flat ? 0.008 : 0.003);
      const L = (flat ? b.c : b.l) * (1 - tol), H = (flat ? b.c : b.h) * (1 + tol);
      n++;
      if (hi >= L && lo <= H) {
        matched++;
        const bLo = Math.min(b.o, b.c), bHi = Math.max(b.o, b.c);
        dev += hi >= bLo && lo <= bHi ? 0 : Math.min(Math.abs(bLo - hi), Math.abs(lo - bHi)) / b.c;
        if (t.fee == null && !t.price) {
          const pL = ((flat ? b.c : b.l) * fx) / k, pH = ((flat ? b.c : b.h) * fx) / k;
          feeIv.push(t.side === 'buy' ? [t.amount - t.qty * pH, t.amount - t.qty * pL] : [t.qty * pL - t.amount, t.qty * pH - t.amount]);
        }
      } else dev += Math.min(Math.abs(lo - H), Math.abs(hi - L)) / b.c + 0.05;
    }
    const feeFit = feeIv.length ? commonFee(feeIv) / feeIv.length : 0;
    const c: Check = { matched, total: trades.length, missing, avgDev: n ? dev / n : 1, shift, feeFit };
    if (!best || c.matched > best.matched || (c.matched === best.matched && (c.missing < best.missing
      || (c.missing === best.missing && (c.feeFit > best.feeFit + 0.2 || (c.feeFit >= best.feeFit - 0.2 && c.avgDev < best.avgDev - 0.0005)))))) best = c;
  }
  return best ?? none;
}

function commonFee(iv: [number, number][]): number {
  const pts = iv.flatMap(([a, b]) => [Math.max(0, a), Math.max(0, b)]).sort((x, y) => x - y);
  let best = 0;
  for (const p of pts) { const c = iv.filter(([a, b]) => a - 0.02 <= p && p <= b + 0.02).length; if (c > best) best = c; }
  return best;
}

export function passes(c: Check): boolean {
  const n = c.total - c.missing;
  if (n < 1 || c.missing > c.total / 2) return false;
  return n <= 2 ? c.matched === n : c.matched / n >= 0.8 && c.avgDev < 0.02;
}

const full = (c: Check) => c.missing === 0 && c.matched === c.total;

export interface Scored { symbol: string; name: string; check: Check; tier: number; fit: NameFit; signals?: Signal[]; logit?: number }

const sure = (s: Scored) => !!s.signals?.some((x) => x.key === 'isin' && x.state === 'ok');
const contradicted = (s: Scored) => !!s.signals?.some((x) => x.state === 'bad' && (x.hard || ((x.key === 'policy' || x.key === 'ter' || x.key === 'hedge') && x.weight <= -3)));

export interface Decision { best: Scored | null; confident: boolean; confidence: number; alternatives: Scored[] }

export function decide(list: Scored[], gated = true): Decision {
  const ok = list.filter((s) => passes(s.check) && !s.signals?.some((x) => x.hard) && (!gated || sure(s) || (s.fit.issuerOk && s.fit.coverage >= 0.5)));
  if (!ok.length) return { best: null, confident: false, confidence: 0, alternatives: [] };
  const ratio = (s: Scored) => s.check.matched / Math.max(1, s.check.total - s.check.missing);
  ok.sort((a, b) => +sure(b) - +sure(a) || ratio(b) - ratio(a) || +contradicted(a) - +contradicted(b) || +full(b.check) - +full(a.check) || b.fit.coverage - a.fit.coverage || a.tier - b.tier
    || b.check.feeFit - a.check.feeFit || a.check.avgDev - b.check.avgDev || b.fit.score - a.fit.score);
  const top = ok[0];
  const listings = ok.filter((s) => s === top || (ratio(s) === ratio(top) && contradicted(s) === contradicted(top) && sameFund(s.name, top.name)));
  const best = listings.sort((a, b) => a.tier - b.tier || +full(b.check) - +full(a.check) || a.check.avgDev - b.check.avgDev)[0];
  const rivals = ok.filter((s) => !sameFund(s.name, best.name) && ratio(s) >= ratio(best) && s.fit.coverage >= best.fit.coverage - 0.25 && !(sure(best) && !sure(s)));
  const n = best.check.total - best.check.missing;
  const confidence = best.logit == null ? 0 : posterior(best.logit, ok.filter((s) => !listings.includes(s) && !sameFund(s.name, best.name)).map((s) => s.logit ?? 0));
  const byName = full(best.check) && best.fit.issuerOk && best.fit.coverage >= 0.75 && (n >= 2 || best.fit.coverage >= 1);
  const confident = !gated ? full(best.check) : (byName || sure(best)) && !contradicted(best) && !rivals.length && (best.logit == null || confidence >= 0.9);
  const seen = new Set([best.symbol]);
  const alternatives = ok.filter((s) => { if (seen.has(s.symbol)) return false; seen.add(s.symbol); return true; }).slice(0, 5);
  return { best, confident, confidence, alternatives };
}

export interface TradeDetail { status: 'ok' | 'bad' | 'missing'; day: string | null; low: number | null; high: number | null; close: number | null; lo: number; hi: number }

export function tradeDetails(trades: TradePoint[], bars: Bar[], shift: number, opts: Omit<CheckOpts, 'shifts' | 'closesOnly'> = {}): TradeDetail[] {
  const splits = opts.splits || [];
  const real = bars.filter((b) => !placeholder(b));
  const byDate = new Map(real.map((b) => [b.d, b]));
  return trades.map((t) => {
    const [lo, hi] = priceRange(t);
    const target = shift ? businessDaysBack(t.date, shift) : t.date;
    const b = byDate.get(target);
    const fx = b && opts.fx ? opts.fx(b.d) : 1;
    if (!b || !fx) return { status: 'missing', day: target, low: null, high: null, close: null, lo, hi };
    const k = splits.filter((s) => s.date > target).reduce((a, s) => a * s.ratio, 1);
    const conv = (x: number) => (x * fx) / k;
    const flat = b.h - b.l <= b.c * 1e-4;
    const tol = (opts.fx ? 0.007 : 0) + (flat ? 0.008 : 0.003);
    const L = conv(flat ? b.c : b.l) * (1 - tol), H = conv(flat ? b.c : b.h) * (1 + tol);
    return { status: hi >= L && lo <= H ? 'ok' : 'bad', day: b.d, low: conv(b.l), high: conv(b.h), close: conv(b.c), lo, hi };
  });
}
