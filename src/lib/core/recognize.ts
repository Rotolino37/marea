import { norm } from './parse';

export interface Known { symbol: string; isin: string; name: string; fund: string }

export const KNOWN_ALIASES: Record<string, Known> = {
  'xtra usa usd 1c ac': { symbol: 'XD9U.MI', isin: 'IE00BJ0KDR00', name: 'Xtrackers MSCI USA UCITS ETF 1C', fund: 'USD' },
  'xtr sto e 600 1cc': { symbol: 'XSX6.MI', isin: 'LU0328475792', name: 'Xtrackers Stoxx Europe 600 UCITS ETF 1C', fund: 'EUR' },
  'xtr msci em mkt cl1': { symbol: 'XMME.MI', isin: 'IE00BTJRMP35', name: 'Xtrackers MSCI Emerging Markets UCITS ETF 1C', fund: 'USD' },
  'xtr msci usd 1c acc': { symbol: 'XMME.MI', isin: 'IE00BTJRMP35', name: 'Xtrackers MSCI Emerging Markets UCITS ETF 1C', fund: 'USD' },
  'xtr msci eur 1cc': { symbol: 'XMEU.MI', isin: 'LU0274209237', name: 'Xtrackers MSCI Europe UCITS ETF 1C', fund: 'EUR' },
  'ishs msci nh am usd': { symbol: 'INAA.MI', isin: 'IE00B14X4M10', name: 'iShares MSCI North America UCITS ETF USD (Dist)', fund: 'USD' },
  'ish msci ex jap usd': { symbol: 'SPXJ.MI', isin: 'IE00B52MJD48', name: 'iShares MSCI Pacific ex-Japan UCITS ETF USD (Dist)', fund: 'USD' },
  'etf msci giappone': { symbol: 'IJPN.MI', isin: 'IE00B02KXH56', name: 'iShares MSCI Japan UCITS ETF USD (Dist)', fund: 'USD' },
};

export function knownAlias(alias: string): Known | null { return KNOWN_ALIASES[norm(alias)] || null; }

const ISSUERS: [RegExp, string][] = [
  [/^(xtr\d?|xtra|xtrk|xtrackers|dbx|dbxt)$/, 'Xtrackers'],
  [/^(ish|ishs|ishr|isha|ishares)$/, 'iShares'],
  [/^(van|vang|vngd|vanguard)$/, 'Vanguard'],
  [/^(amu|amun|amundi|lyx|lyxor)$/, 'Amundi'],
  [/^(inv|invs|invesco)$/, 'Invesco'],
  [/^(spdr|ssga)$/, 'SPDR'],
  [/^(wt|wtree|wisdomtree)$/, 'WisdomTree'],
  [/^(lg|l&g)$/, 'L&G'],
  [/^(hsbc)$/, 'HSBC'],
  [/^(ubs|ubsetf)$/, 'UBS'],
  [/^(bnp|bnpp)$/, 'BNP Paribas'],
  [/^(vaneck|vnk)$/, 'VanEck'],
  [/^(jpm|jpmorgan)$/, 'JPMorgan'],
  [/^(frk|franklin)$/, 'Franklin'],
  [/^(glx|globalx)$/, 'Global X'],
  [/^(fid|fidelity)$/, 'Fidelity'],
];

const TERMS: Record<string, string> = {
  sto: 'Stoxx', stoxx: 'Stoxx', stx: 'Stoxx', em: 'Emerging Markets', emg: 'Emerging Markets', emerg: 'Emerging Markets', emerging: 'Emerging Markets',
  mkt: '', mkts: '', markets: '', giappone: 'Japan', giap: 'Japan', jap: 'Japan', jpn: 'Japan', japan: 'Japan', giapp: 'Japan',
  usa: 'USA', wd: 'World', wld: 'World', wrld: 'World', world: 'World', mondo: 'World', cr: 'Core', core: 'Core', glb: 'Global', gbl: 'Global',
  aut: 'Automation', autom: 'Automation', artifi: 'Artificial Intelligence', artif: 'Artificial Intelligence', corp: 'Corporate', bd: 'Bond', bnd: 'Bond',
  bond: 'Bond', obbl: 'Bond', egb: 'Eurozone Government Bond', gov: 'Government', govt: 'Government', infl: 'Inflation', sm: 'Small', smcap: 'Small Cap',
  smallcap: 'Small Cap', div: 'Dividend', divid: 'Dividend', hy: 'High Yield', sp: 'S&P', 'sp500': 'S&P 500', nasd: 'Nasdaq', ndx: 'Nasdaq 100',
  nasdaq: 'Nasdaq', pac: 'Pacific', pacif: 'Pacific', pacific: 'Pacific', dev: 'Developed', devel: 'Developed', germania: 'Germany', italia: 'Italy',
  francia: 'France', spagna: 'Spain', svizzera: 'Switzerland', cina: 'China', china: 'China', india: 'India', hlth: 'Health Care', health: 'Health Care',
  sanita: 'Health Care', tech: 'Technology', semic: 'Semiconductor', semicond: 'Semiconductor', clean: 'Clean Energy', gold: 'Gold', oro: 'Gold',
  argento: 'Silver', comm: 'Commodity', commod: 'Commodity', min: 'Minimum', vol: 'Volatility', mom: 'Momentum', qual: 'Quality', val: 'Value',
  eq: 'Equity', eqw: 'Equal Weight', ftse: 'FTSE', mib: 'MIB', msci: 'MSCI', acwi: 'ACWI', imi: 'IMI', esg: 'ESG', sri: 'SRI', all: 'All',
};

const GEO = new Set(['USA', 'World', 'Europe', 'Japan', 'Emerging Markets', 'ACWI', 'North America', 'Pacific', 'EMU', 'China', 'India', 'UK', 'Germany', 'Italy', 'France', 'Spain', 'Switzerland', 'Korea', 'Taiwan', 'Brazil', 'Canada', 'Australia']);

const GENERIC = new Set(['ucits', 'etf', 'etfs', 'fund', 'acc', 'dist', 'usd', 'eur', 'gbp', 'chf', 'plc', 'inc', 'ord', 'msci', 'ftse', 'index', 'idx', 'shs', 'share', 'shares', 'class', 'public', 'limited', 'company', 'trust', 'units', 'unit', 'the', 'and', 'ishsiii', 'ishsv', 'ishsvii', 'ishsiv', 'ishs', 'xtr', 'ucit', 'uci', 'uc']);

const NOISE = new Set(['1c', '1cc', '1d', '2c', '2d', '3c', '4c', '5c', '1', 'cl1', 'cl', 'acc', 'ac', 'a', 'c', 'd', 'dist', 'dis', 'usd', 'gbp', 'chf', 'jpy',
  'ucits', 'etf', 'etc', 't', 'h', 'hdg', 'hedged', 'qta', 'val', 'nom', 'cap', 'inc', 'spa', 'plc', 'sa', 'ag', 'nv', 'ord', 'az']);

export interface Expanded { issuer: string | null; words: string[]; raw: string[]; queries: string[] }

export function tokens(s: string): string[] {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9&]+/).filter(Boolean);
}

export function expandAlias(alias: string): Expanded {
  const tk = tokens(alias.replace(/\bqta[\s\S]*$/i, ''));
  let issuer: string | null = null;
  const words: string[] = [];
  const raw: string[] = [];
  for (let i = 0; i < tk.length; i++) {
    const w = tk[i], prev = tk[i - 1], next = tk[i + 1];
    if (!issuer && i < 2) { const hit = ISSUERS.find(([re]) => re.test(w)); if (hit) { issuer = hit[1]; continue; } }
    if ((w === 'nh' || w === 'n' || w === 'nord' || w === 'north') && (next === 'am' || next === 'amer' || next === 'america')) { words.push('North America'); raw.push(w, next); i++; continue; }
    if (w === 'ex' && next) { const n = TERMS[next] ?? next; words.push('ex ' + n); raw.push(w, next); i++; continue; }
    if (w === 'e' && (prev === 'sto' || prev === 'stoxx' || prev === 'euro')) { words.push('Europe'); continue; }
    if (w === 'eur' || w === 'euro') {
      if (prev === 'msci' || prev === 'sto' || prev === 'stoxx' || prev === 'ftse') { words.push('Europe'); raw.push(w); }
      continue;
    }
    if (w === 'ac' && prev === 'msci') { words.push('ACWI'); raw.push(w); continue; }
    if (w === 'am' && prev === 'msci') { words.push('America'); raw.push(w); continue; }
    if (NOISE.has(w)) continue;
    if (/^\d+c+$/.test(w)) continue;
    raw.push(w);
    const t = TERMS[w];
    if (t === '') continue;
    words.push(t ?? (w.length <= 2 ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)));
  }
  const uniq = (a: string[]) => {
    const seen = new Set<string>();
    return a.map((x) => x.replace(/\s+/g, ' ').trim()).filter((x) => { const k = x.toLowerCase(); if (x.length < 2 || seen.has(k)) return false; seen.add(k); return true; });
  };
  const body = words.join(' ');
  const family = /\b(MSCI|FTSE|S&P|Stoxx|Nasdaq|Dow|Bloomberg|Markit|Solactive|Euro)\b/i.test(body);
  const geo = words.findIndex((w) => GEO.has(w));
  const qs = [issuer ? `${issuer} ${body}` : body];
  if (!family && geo >= 0) {
    const w2 = [...words];
    w2.splice(geo, 0, 'MSCI');
    qs.unshift([issuer, ...w2].filter(Boolean).join(' '));
  }
  if (words.some((w) => w.startsWith('ex '))) qs.push([issuer, ...words.map((w) => (w.startsWith('ex ') ? 'Pacific ' + w : w))].filter(Boolean).join(' '));
  qs.push(body, raw.join(' '));
  for (let n = words.length - 1; n >= 1; n--) qs.push([issuer, ...words.slice(0, n)].filter(Boolean).join(' '));
  if (issuer) qs.push(issuer);
  return { issuer, words, raw, queries: uniq(qs).filter((q) => q.length > 2) };
}

export function nameScore(e: Expanded, name: string): number {
  const nt = tokens(name);
  if (!nt.length) return 0;
  const wanted = e.words.flatMap((w) => tokens(w));
  let hit = 0;
  for (const w of wanted) if (nt.some((x) => x === w || (w.length >= 3 && x.startsWith(w)) || (x.length >= 3 && w.startsWith(x)))) hit++;
  for (const r of e.raw) if (!wanted.includes(r) && r.length >= 3 && nt.some((x) => x.startsWith(r))) hit += 0.5;
  const issuerTok = e.issuer ? tokens(e.issuer) : [];
  const issuerHit = e.issuer ? issuerTok.every((w) => nt.some((x) => x.startsWith(w.slice(0, 4)) || w.startsWith(x.slice(0, 4)))) : false;
  const known = (x: string) => GENERIC.has(x) || x.length <= 2 || /^\d/.test(x) || issuerTok.some((w) => x.startsWith(w.slice(0, 3)))
    || wanted.some((w) => x === w || (w.length >= 3 && x.startsWith(w)) || (x.length >= 3 && w.startsWith(x)))
    || e.raw.some((r) => r.length >= 3 && x.startsWith(r));
  const extra = nt.filter((x) => !known(x)).length;
  const base = wanted.length ? hit / wanted.length : 0;
  return Math.min(1, base) * 0.8 + (e.issuer ? (issuerHit ? 0.2 : -0.2) : 0.1) - Math.min(0.3, extra * 0.06);
}

export interface TradePoint { date: string; qty: number; amount: number; side: 'buy' | 'sell'; fee: number | null; price: number | null }
export interface Bar { d: string; o: number; h: number; l: number; c: number }
export interface Check { matched: number; total: number; avgDev: number; shift: number; feeFit: number }

export function maxFee(amount: number): number { return Math.min(30, Math.max(4.5, amount * 0.013)); }

function priceRange(t: TradePoint): [number, number] {
  if (t.price && t.price > 0) return [t.price * 0.998, t.price * 1.002];
  const g = t.amount / t.qty;
  if (t.fee != null && t.fee >= 0) {
    const n = t.side === 'buy' ? (t.amount - t.fee) / t.qty : (t.amount + t.fee) / t.qty;
    return [Math.min(g, n) * 0.999, Math.max(g, n) * 1.001];
  }
  const f = maxFee(t.amount) / t.qty;
  return t.side === 'buy' ? [g - f, g * 1.0005] : [g * 0.9995, g + f];
}

function barIndex(bars: Bar[], d: string): number {
  let lo = 0, hi = bars.length - 1, at = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (bars[m].d <= d) { at = m; lo = m + 1; } else hi = m - 1; }
  return at;
}

const dayGap = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

export interface CheckOpts { splits?: { date: string; ratio: number }[]; fx?: (d: string) => number | null; closesOnly?: boolean; shifts?: number[] }

export function checkTrades(trades: TradePoint[], bars: Bar[], opts: CheckOpts = {}): Check {
  const splits = opts.splits || [];
  const none: Check = { matched: 0, total: trades.length, avgDev: 1, shift: 0, feeFit: 0 };
  if (!bars.length) return none;
  let best: Check | null = null;
  for (const shift of opts.shifts?.length ? opts.shifts : [0, 1, 2, 3]) {
    let matched = 0, dev = 0, n = 0;
    const feeIv: [number, number][] = [];
    for (const t of trades) {
      const i0 = barIndex(bars, t.date);
      if (i0 < 0 || dayGap(bars[i0].d, t.date) > 5) continue;
      const i = i0 - shift;
      if (i < 0) continue;
      const b = bars[i];
      const k = splits.filter((s) => s.date > t.date).reduce((a, s) => a * s.ratio, 1);
      const fx = opts.fx ? opts.fx(b.d) : 1;
      if (!fx) continue;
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
          const pL = (flat ? b.c : b.l) * fx / k, pH = (flat ? b.c : b.h) * fx / k;
          feeIv.push(t.side === 'buy' ? [t.amount - t.qty * pH, t.amount - t.qty * pL] : [t.qty * pL - t.amount, t.qty * pH - t.amount]);
        }
      } else dev += Math.min(Math.abs(lo - H), Math.abs(hi - L)) / b.c + 0.05;
    }
    const feeFit = feeIv.length ? commonFee(feeIv) / feeIv.length : 0;
    const c: Check = { matched, total: trades.length, avgDev: n ? dev / n : 1, shift, feeFit };
    if (!best || c.matched > best.matched || (c.matched === best.matched && (c.feeFit > best.feeFit + 0.2 || (c.feeFit >= best.feeFit - 0.2 && c.avgDev < best.avgDev - 0.0005)))) best = c;
  }
  return best ?? none;
}

function commonFee(iv: [number, number][]): number {
  const pts = iv.flatMap(([a, b]) => [Math.max(0, a), Math.max(0, b)]).sort((x, y) => x - y);
  let best = 0;
  for (const p of pts) { const c = iv.filter(([a, b]) => a - 0.02 <= p && p <= b + 0.02).length; if (c > best) best = c; }
  return best;
}

export interface Scored { symbol: string; name: string; check: Check; preferred: boolean; nameScore: number }

export function passes(c: Check): boolean {
  if (!c.total) return false;
  const r = c.matched / c.total;
  return c.total <= 2 ? c.matched === c.total : r >= 0.75 && c.avgDev < 0.02;
}

export function rank(list: Scored[]): Scored[] {
  return list.filter((c) => passes(c.check)).sort((a, b) =>
    b.check.matched / b.check.total - a.check.matched / a.check.total
    || b.check.feeFit - a.check.feeFit
    || a.check.avgDev - b.check.avgDev
    || b.nameScore - a.nameScore);
}

export function pickBest(list: Scored[]): { best: Scored | null; confident: boolean; alternatives: Scored[] } {
  const ok = rank(list);
  if (!ok.length) return { best: null, confident: false, alternatives: [] };
  const top = ok[0];
  const same = (a: Scored) => a.check.matched === top.check.matched && Math.abs(a.check.avgDev - top.check.avgDev) < 0.003 && Math.abs(a.check.feeFit - top.check.feeFit) < 0.15;
  const tied = ok.filter(same);
  const best = tied.find((c) => c.preferred && c.nameScore >= top.nameScore - 0.25) || tied.sort((a, b) => b.nameScore - a.nameScore || +b.preferred - +a.preferred)[0];
  const rivals = ok.filter((c) => c !== best && baseOf(c.symbol) !== baseOf(best.symbol) && Math.abs(c.check.avgDev - best.check.avgDev) < 0.004 && c.check.matched === best.check.matched);
  const strongName = best.nameScore >= 0.6;
  const confident = best.check.matched === best.check.total && (best.check.total >= 3 || strongName) && (!rivals.length || (strongName && rivals.every((r) => r.nameScore < best.nameScore - 0.2)));
  return { best, confident, alternatives: ok.filter((c) => c !== best).slice(0, 4) };
}

const baseOf = (s: string) => s.split('.')[0];
