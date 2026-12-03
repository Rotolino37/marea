import { checkTrades, expandAlias, knownAlias, nameScore, pickBest, type Bar, type Scored, type TradePoint } from './recognize';
import type { Tx } from './types';

export interface Hit { symbol: string; name: string; exchange: string; type: string; price: number | null; isin?: string | null; fund?: string | null }
export interface Listed { isin: string; mic: string; name: string }
export interface ListedCode { code: string; fund: string | null }
export interface Hist { bars: Bar[]; splits: { date: string; ratio: number }[]; currency: string | null; name: string | null }

export interface Net {
  lookup(q: string, start?: number): Promise<{ hits: Hit[]; total: number }>;
  search(q: string): Promise<Hit[]>;
  history(symbol: string, from: string, to: string): Promise<Hist>;
  closes(symbols: string[], range: string): Promise<Record<string, Hist>>;
  listed?(q: string): Promise<Listed[]>;
  listedCode?(row: Listed): Promise<ListedCode | null>;
}

export interface Alternative { symbol: string; name: string; matched: number; total: number; avgDev: number }

export interface Suggestion {
  alias: string; symbol: string; name: string; isin: string | null; fund: string | null; type: string | null;
  matched: number; total: number; avgDev: number; confident: boolean; source: 'known' | 'search';
  currency: string | null; shift: number; alternatives: Alternative[];
}

export interface Ctx { prefer: string[]; acct: string; today?: string; shifts?: number[]; log?: (m: string) => void }

const EUR_SUFFIX = ['.MI', '.DE', '.F', '.PA', '.AS', '.BR', '.MC', '.VI', '.SG', '.DU', '.MU', '.HM', '.BE', '.LS', '.IR', '.HE', '.AT', '.ST'];
const suffixOf = (s: string) => (/=X$|^\^/.test(s) ? '=' : s.includes('.') ? s.slice(s.lastIndexOf('.')) : '');
const FUND_TYPES = new Set(['ETF', 'EQUITY', 'MUTUALFUND']);

export function tradePoints(trades: Tx[]): TradePoint[] {
  return trades
    .filter((t) => t.quantity && t.quantity > 0 && t.amount && (t.kind === 'buy' || t.kind === 'sell'))
    .map((t) => ({ date: t.date, qty: t.quantity!, amount: Math.abs(t.amount), side: t.kind === 'sell' ? 'sell' : 'buy', fee: t.fee != null ? Math.abs(t.fee) : null, price: t.price ?? null }));
}

const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);

interface Cand { hit: Hit; score: number; source: 'known' | 'search' }

export async function identify(net: Net, alias: string, trades: Tx[], ctx: Ctx): Promise<Suggestion | null> {
  const log = ctx.log || (() => {});
  const pts = tradePoints(trades);
  if (!pts.length) return null;
  const isin = trades.find((t) => t.isin)?.isin || alias.match(/\b[A-Z]{2}[A-Z0-9]{9}\d\b/)?.[0] || null;
  const known = knownAlias(alias);
  const e = expandAlias(alias);
  const acct = trades[0].currency || ctx.acct || 'EUR';
  const prefer = ctx.prefer.length ? ctx.prefer : ['.MI'];
  const eurLike = acct === 'EUR';
  const tierOf = (s: string) => (prefer.includes(suffixOf(s)) ? 0 : eurLike && EUR_SUFFIX.includes(suffixOf(s)) ? 1 : suffixOf(s) === '=' ? 9 : 2);

  const pool = new Map<string, Cand>();
  const add = (h: Hit, score: number, source: 'known' | 'search' = 'search') => {
    if (!FUND_TYPES.has(h.type.toUpperCase())) return;
    const cur = pool.get(h.symbol);
    const hit = { ...h, type: h.type.toUpperCase(), isin: h.isin ?? cur?.hit.isin, fund: h.fund ?? cur?.hit.fund };
    if (!cur || cur.score < score) pool.set(h.symbol, { hit, score, source: cur?.source === 'known' ? 'known' : source });
    else cur.hit = { ...cur.hit, isin: cur.hit.isin ?? h.isin, fund: cur.hit.fund ?? h.fund };
  };
  if (known) add({ symbol: known.symbol, name: known.name, exchange: '', type: 'ETF', price: null }, 1.2, 'known');
  if (isin) for (const h of await net.search(isin).catch(() => [])) add(h, 1.1);
  if (/^[A-Z0-9]{1,6}(\.[A-Z]{1,3})?$/.test(alias.trim())) for (const h of await net.search(alias.trim()).catch(() => [])) add(h, h.symbol === alias.trim() ? 1.1 : nameScore(e, h.name));

  const strong = () => [...pool.values()].filter((c) => tierOf(c.hit.symbol) === 0 && c.score >= 0.7).length;
  let lookups = 0;
  for (const q of e.queries) {
    if (lookups >= 6 || (lookups >= 2 && strong() >= 3)) break;
    for (let start = 0; start < 300; start += 100) {
      lookups++;
      const r = await net.lookup(q, start).catch(() => ({ hits: [] as Hit[], total: 0 }));
      log(`lookup "${q}" @${start}: ${r.hits.length}/${r.total}`);
      for (const h of r.hits) add(h, nameScore(e, h.name));
      if (start + 100 >= r.total || strong() >= 3 || q === e.issuer) break;
    }
    if (lookups <= 3) for (const h of await net.search(q).catch(() => [])) add(h, nameScore(e, h.name));
  }

  if (net.listed && prefer.includes('.MI') && strong() < 2 && e.words.length) {
    const rows = await net.listed(e.queries[0]).catch(() => [] as Awaited<ReturnType<NonNullable<Net['listed']>>>);
    const mil = rows.filter((r) => /^(ETFP|MTAA|XMIL|MTA|SEDX|ETCP|EXM|ATFX|BIT)$/.test(r.mic) || !r.mic)
      .map((r) => ({ r, s: nameScore(e, r.name) })).filter((x) => x.s >= 0.5).sort((a, b) => b.s - a.s);
    const seen = new Set<string>();
    for (const { r, s } of mil) {
      if (seen.has(r.isin) || seen.size >= 8) continue;
      seen.add(r.isin);
      const code = net.listedCode ? await net.listedCode(r).catch(() => null) : null;
      const type = /^(ETFP|ETCP)$/.test(r.mic) ? 'ETF' : 'EQUITY';
      if (code) add({ symbol: `${code.code}.MI`, name: r.name, exchange: 'MIL', type, price: null, isin: r.isin, fund: code.fund }, s);
      else for (const h of await net.search(r.isin).catch(() => [] as Hit[])) add({ ...h, isin: r.isin }, s);
      log(`listed ${r.isin} ${r.name}: ${code?.code ?? '-'}`);
    }
  }

  const preferredBases = new Set([...pool.keys()].filter((k) => tierOf(k) === 0).map((k) => k.split('.')[0]));
  const sib = [...pool.values()].filter((c) => tierOf(c.hit.symbol) !== 0 && c.score >= 0.6 && c.hit.symbol.includes('.') && !preferredBases.has(c.hit.symbol.split('.')[0]))
    .sort((a, b) => b.score - a.score).slice(0, 12);
  for (const c of sib) {
    const sym = c.hit.symbol.split('.')[0] + prefer[0];
    if (!pool.has(sym)) { pool.set(sym, { hit: { ...c.hit, symbol: sym, price: null, exchange: '' }, score: c.score * 0.95, source: 'search' }); preferredBases.add(sym.split('.')[0]); }
  }

  const last = pts.reduce((a, b) => (a.date > b.date ? a : b));
  const first = pts.reduce((a, b) => (a.date < b.date ? a : b));
  const years = Math.max(0, (Date.parse(ctx.today || new Date().toISOString().slice(0, 10)) - Date.parse(last.date)) / 3.156e10);
  const unit = last.amount / last.qty;
  const band = Math.pow(1 / 0.55, years + 0.5);
  const plausible = (c: Cand) => {
    const p = c.hit.price;
    if (p == null || c.score >= 1 || c.hit.type === 'EQUITY' || tierOf(c.hit.symbol) === 2) return true;
    return p / unit <= band && unit / p <= band;
  };

  const histCache = new Map<string, Promise<Hist | null>>();
  const from = addDays(first.date, -12), to = addDays(last.date, 6);
  const hist = (s: string) => {
    let p = histCache.get(s);
    if (!p) { p = net.history(s, from, to).catch(() => null); histCache.set(s, p); }
    return p;
  };
  const fxCache = new Map<string, Promise<((d: string) => number | null) | null>>();
  const fxFor = (cur: string) => {
    let p = fxCache.get(cur);
    if (!p) {
      const pence = cur === 'GBp' || cur === 'GBX';
      const base = pence ? 'GBP' : cur;
      p = net.history(`${acct}${base}=X`, from, to).then((h) => {
        if (!h.bars.length) return null;
        return (d: string) => {
          let v: number | null = null;
          for (const b of h.bars) { if (b.d <= d) v = b.c; else break; }
          v = v ?? h.bars[0].c;
          return v ? 1 / (v * (pence ? 100 : 1)) : null;
        };
      }).catch(() => null);
      fxCache.set(cur, p);
    }
    return p;
  };

  const scored: (Scored & { cand: Cand; currency: string | null })[] = [];
  const verify = async (list: Cand[]) => {
    await Promise.all(list.map(async (c) => {
      if (scored.some((s) => s.symbol === c.hit.symbol)) return;
      const h = await hist(c.hit.symbol);
      if (!h || !h.bars.length) return;
      let fx: ((d: string) => number | null) | undefined;
      if (h.currency && h.currency !== acct) { const f = await fxFor(h.currency); if (!f) return; fx = f; }
      const check = checkTrades(pts, h.bars, { splits: h.splits, fx, shifts: ctx.shifts });
      log(`  ${c.hit.symbol} ${h.currency} ${check.matched}/${check.total} dev ${(check.avgDev * 100).toFixed(2)}% fee ${check.feeFit.toFixed(2)} name ${c.score.toFixed(2)}`);
      scored.push({ symbol: c.hit.symbol, name: h.name || c.hit.name, check, preferred: tierOf(c.hit.symbol) === 0, nameScore: c.score, cand: c, currency: h.currency });
    }));
  };

  const screen = async (list: Cand[], keep: number): Promise<Cand[]> => {
    if (list.length <= keep) return list;
    const range = years + (Date.parse(last.date) - Date.parse(first.date)) / 3.156e10 > 1.8 ? '5y' : '2y';
    const out: { c: Cand; r: number; dev: number }[] = [];
    for (let i = 0; i < list.length; i += 20) {
      const part = list.slice(i, i + 20);
      const got = await net.closes(part.map((c) => c.hit.symbol), range).catch(() => null);
      for (const c of part) {
        const h = got?.[c.hit.symbol];
        if (!got) { out.push({ c, r: 0.5, dev: 0.5 }); continue; }
        if (!h || !h.bars.length) continue;
        if (h.currency && h.currency !== acct) { out.push({ c, r: 0.5, dev: 0.5 }); continue; }
        const k = checkTrades(pts, h.bars, { closesOnly: true, splits: h.splits, shifts: ctx.shifts });
        out.push({ c, r: k.total ? k.matched / k.total : 0, dev: k.avgDev });
      }
    }
    return out.filter((x) => x.r >= 0.5).sort((a, b) => b.r - a.r || a.dev - b.dev || b.c.score - a.c.score).slice(0, keep).map((x) => x.c);
  };

  const decide = () => {
    const { best, confident, alternatives } = pickBest(scored);
    if (!best) return null;
    const s = scored.find((x) => x.symbol === best.symbol)!;
    const type = s.cand.hit.type;
    return {
      alias, symbol: best.symbol, name: best.name, isin: known?.symbol === best.symbol ? known.isin : s.cand.hit.isin || isin, shift: best.check.shift, fund: known?.symbol === best.symbol ? known.fund : s.cand.hit.fund ?? null,
      type: type === 'EQUITY' ? 'Azione' : type === 'ETF' ? 'ETF' : type === 'MUTUALFUND' ? 'Fondo' : type,
      matched: best.check.matched, total: best.check.total, avgDev: best.check.avgDev, confident, source: s.cand.source, currency: s.currency,
      alternatives: alternatives.map((a) => ({ symbol: a.symbol, name: a.name, matched: a.check.matched, total: a.check.total, avgDev: a.check.avgDev })),
    } satisfies Suggestion;
  };

  const all = () => [...pool.values()].filter(plausible).sort((a, b) => b.score - a.score);
  for (const tier of [0, 1, 2]) {
    const named = all().filter((c) => tierOf(c.hit.symbol) === tier && c.score >= 0.45);
    await verify(await screen(named.slice(0, 40), 10));
    const r = decide();
    if (r && (r.confident || tier === 2)) return r;
    if (r && tier === 1) return r;
  }
  const r = decide();
  if (r) return r;

  if (e.issuer || e.words.length) {
    const q = e.issuer || e.words[0];
    for (let start = 0; start < 300; start += 100) {
      const res = await net.lookup(q, start).catch(() => ({ hits: [] as Hit[], total: 0 }));
      log(`broad "${q}" @${start}: ${res.hits.length}/${res.total}`);
      for (const h of res.hits) add(h, nameScore(e, h.name));
      if (start + 100 >= res.total) break;
    }
    const wide = all().filter((c) => tierOf(c.hit.symbol) <= (eurLike ? 1 : 0) && !scored.some((s) => s.symbol === c.hit.symbol));
    await verify(await screen(wide, 6));
  }
  return decide();
}
