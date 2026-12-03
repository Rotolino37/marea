import { checkTrades, decide, expandAlias, knownAlias, nameFit, type Bar, type NameFit, type Scored, type TradePoint } from './recognize';
import type { Tx } from './types';

export interface Hit { symbol: string; name: string; exchange: string; type: string; price: number | null; isin?: string | null; fund?: string | null }
export interface Hist { bars: Bar[]; splits: { date: string; ratio: number }[]; currency: string | null; name: string | null }
export interface Listed { isin: string; mic: string; name: string }
export interface ListedCode { code: string; fund: string | null }
export interface Listing { mic: string; ticker: string; currency: string }

export interface Net {
  lookup(q: string, start?: number): Promise<{ hits: Hit[]; total: number }>;
  search(q: string): Promise<Hit[]>;
  history(symbol: string, from: string, to: string): Promise<Hist>;
  closes(symbols: string[], range: string): Promise<Record<string, Hist>>;
  listed?(q: string): Promise<Listed[]>;
  listedCode?(row: Listed): Promise<ListedCode | null>;
  listings?(isin: string): Promise<Listing[]>;
}

export interface Alternative { symbol: string; name: string; matched: number; total: number; avgDev: number }

export interface Suggestion {
  alias: string; symbol: string; name: string; isin: string | null; fund: string | null; type: string | null;
  matched: number; total: number; avgDev: number; confident: boolean; source: 'known' | 'search';
  currency: string | null; shift: number; alternatives: Alternative[];
}

export interface Ctx { prefer: string[]; acct: string; today?: string; shifts?: number[]; log?: (m: string) => void }

const EUR_SUFFIX = ['.MI', '.DE', '.F', '.PA', '.AS', '.BR', '.MC', '.VI', '.SG', '.DU', '.MU', '.HM', '.BE', '.LS', '.IR', '.HE', '.AT'];
const MIL_VENUES = /^(ETFP|ETCP|MTAA|XMIL|MTA|SEDX|EXM|BIT|EOTC|MOTX)$/;
const suffixOf = (s: string) => (/=X$|^\^/.test(s) ? '=' : s.includes('.') ? s.slice(s.lastIndexOf('.')) : '');
const FUND_TYPES = new Set(['ETF', 'EQUITY', 'MUTUALFUND']);
const MIC_SUFFIX: Record<string, string> = { xmil: '.MI', etfp: '.MI', xetr: '.DE', xams: '.AS', xpar: '.PA', xbru: '.BR', xlis: '.LS', xlon: '.L', xswx: '.SW', xstu: '.SG', xfra: '.F', xmad: '.MC', xwbo: '.VI', xdub: '.IR' };

export function tradePoints(trades: Tx[]): TradePoint[] {
  return trades
    .filter((t) => t.quantity && t.quantity > 0 && t.amount && (t.kind === 'buy' || t.kind === 'sell'))
    .map((t) => ({ date: t.date, qty: t.quantity!, amount: Math.abs(t.amount), side: t.kind === 'sell' ? 'sell' : 'buy', fee: t.fee != null ? Math.abs(t.fee) : null, price: t.price ?? null }));
}

const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);

interface Cand { hit: Hit; names: string[]; fit: NameFit; source: 'known' | 'search' }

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
  const fitOf = (names: string[]): NameFit => names.map((n) => nameFit(e, n))
    .reduce((a, b) => (b.coverage > a.coverage || (b.coverage === a.coverage && b.score > a.score) ? b : a), { coverage: 0, issuerOk: false, score: -1 });

  const pool = new Map<string, Cand>();
  const add = (h: Hit, source: 'known' | 'search' = 'search') => {
    const type = h.type.toUpperCase();
    if (!FUND_TYPES.has(type) || !h.symbol) return;
    const cur = pool.get(h.symbol);
    const names = [...new Set([...(cur?.names || []), h.name].filter(Boolean))];
    const hit: Hit = { ...(cur?.hit || h), type: cur?.hit.type || type, isin: cur?.hit.isin ?? h.isin ?? null, fund: cur?.hit.fund ?? h.fund ?? null, price: cur?.hit.price ?? h.price };
    pool.set(h.symbol, { hit, names, fit: fitOf(names), source: cur?.source === 'known' || source === 'known' ? 'known' : 'search' });
  };
  const good = (c: Cand) => c.fit.issuerOk && c.fit.coverage >= 0.5;
  const strong = () => [...pool.values()].filter((c) => tierOf(c.hit.symbol) === 0 && good(c) && c.fit.coverage >= 0.75).length;

  if (known) add({ symbol: known.symbol, name: known.name, exchange: '', type: 'ETF', price: null, isin: known.isin, fund: known.fund }, 'known');
  if (isin) for (const h of await net.search(isin).catch(() => [] as Hit[])) add({ ...h, isin });
  const tick = alias.trim();
  if (/^[A-Z0-9]{1,6}(\.[A-Z]{1,3})?$/.test(tick)) for (const h of await net.search(tick).catch(() => [] as Hit[])) add(h);

  const qs = e.queries;
  for (const q of qs.slice(0, 2)) for (const h of await net.search(q).catch(() => [] as Hit[])) add(h);
  let lookups = 0;
  for (const q of qs) {
    if (lookups >= 6 || (lookups >= 2 && strong() >= 2)) break;
    for (let start = 0; start < 300; start += 100) {
      lookups++;
      const r = await net.lookup(q, start).catch(() => ({ hits: [] as Hit[], total: 0 }));
      log(`lookup "${q}" @${start}: ${r.hits.length}/${r.total}`);
      for (const h of r.hits) add(h);
      if (start + 100 >= r.total || strong() >= 2 || q === e.issuer) break;
    }
  }

  if (net.listed && prefer.includes('.MI')) {
    const rows: Listed[] = [];
    for (const q of [isin, ...qs.slice(0, 3)].filter((x): x is string => !!x)) {
      const got = await net.listed(q).catch(() => [] as Listed[]);
      for (const r of got) if (MIL_VENUES.test(r.mic) && !rows.some((x) => x.isin === r.isin)) rows.push(r);
      if (rows.filter((r) => { const f = nameFit(e, r.name); return f.issuerOk && f.coverage >= 0.75; }).length >= 3) break;
    }
    const ranked = rows.map((r) => ({ r, f: nameFit(e, r.name) })).filter((x) => (isin && x.r.isin === isin) || (x.f.issuerOk && x.f.coverage >= 0.5))
      .sort((a, b) => b.f.coverage - a.f.coverage || b.f.score - a.f.score).slice(0, 8);
    for (const { r } of ranked) {
      const code = net.listedCode ? await net.listedCode(r).catch(() => null) : null;
      log(`borsa ${r.isin} ${r.mic} ${r.name}: ${code?.code ?? '-'}`);
      if (code) add({ symbol: `${code.code}.MI`, name: r.name, exchange: 'MIL', type: /^(ETFP|ETCP)$/.test(r.mic) ? 'ETF' : 'EQUITY', price: null, isin: r.isin, fund: code.fund });
    }
  }

  const homeBases = new Set([...pool.keys()].filter((k) => tierOf(k) === 0).map((k) => k.split('.')[0]));
  const sib = [...pool.values()].filter((c) => tierOf(c.hit.symbol) !== 0 && good(c) && c.hit.symbol.includes('.') && !homeBases.has(c.hit.symbol.split('.')[0]))
    .sort((a, b) => b.fit.coverage - a.fit.coverage || b.fit.score - a.fit.score).slice(0, 10);
  for (const c of sib) {
    const sym = c.hit.symbol.split('.')[0] + prefer[0];
    if (pool.has(sym) || !prefer[0]) continue;
    pool.set(sym, { ...c, hit: { ...c.hit, symbol: sym, price: null, exchange: '' } });
    homeBases.add(sym.split('.')[0]);
  }

  const last = pts.reduce((a, b) => (a.date > b.date ? a : b));
  const first = pts.reduce((a, b) => (a.date < b.date ? a : b));
  const today = ctx.today || new Date().toISOString().slice(0, 10);
  const years = Math.max(0, (Date.parse(today) - Date.parse(last.date)) / 3.156e10);
  const unit = last.amount / last.qty;
  const band = Math.pow(2, years + 0.5);
  const plausible = (c: Cand) => {
    const p = c.hit.price;
    if (p == null || c.source === 'known' || c.hit.type === 'EQUITY' || tierOf(c.hit.symbol) === 2) return true;
    return p / unit <= band && unit / p <= band;
  };

  const histCache = new Map<string, Promise<Hist | null>>();
  const from = addDays(first.date, -14);
  const hist = (s: string) => {
    let p = histCache.get(s);
    if (!p) { p = net.history(s, from, today).catch(() => null); histCache.set(s, p); }
    return p;
  };
  const fxCache = new Map<string, Promise<((d: string) => number | null) | null>>();
  const fxFor = (cur: string) => {
    let p = fxCache.get(cur);
    if (!p) {
      const pence = cur === 'GBp' || cur === 'GBX';
      p = net.history(`${acct}${pence ? 'GBP' : cur}=X`, from, addDays(last.date, 7)).then((h) => {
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
      const names = h.name ? [h.name, ...c.names] : c.names;
      const fit = fitOf(names);
      const name = h.name && h.name.length >= (c.hit.name || '').length ? h.name : c.hit.name || h.name || c.hit.symbol;
      log(`  ${c.hit.symbol} ${h.currency} ${check.matched}/${check.total} miss ${check.missing} dev ${(check.avgDev * 100).toFixed(2)}% shift ${check.shift} cov ${fit.coverage.toFixed(2)} iss ${fit.issuerOk} "${name}"`);
      scored.push({ symbol: c.hit.symbol, name, check, tier: tierOf(c.hit.symbol), fit, cand: c, currency: h.currency });
    }));
  };

  const screen = async (list: Cand[], keep: number): Promise<Cand[]> => {
    if (list.length <= keep) return list;
    const span = (Date.parse(today) - Date.parse(first.date)) / 3.156e10;
    const range = span > 4.5 ? '10y' : span > 1.8 ? '5y' : '2y';
    const out: { c: Cand; r: number; dev: number }[] = [];
    for (let i = 0; i < list.length; i += 20) {
      const part = list.slice(i, i + 20);
      const got = await net.closes(part.map((c) => c.hit.symbol), range).catch(() => null);
      for (const c of part) {
        if (!got) { out.push({ c, r: 0.5, dev: 0.5 }); continue; }
        const h = got[c.hit.symbol];
        if (!h || !h.bars.length) continue;
        if (h.currency && h.currency !== acct) { out.push({ c, r: 0.5, dev: 0.5 }); continue; }
        const k = checkTrades(pts, h.bars, { closesOnly: true, splits: h.splits, shifts: ctx.shifts });
        const n = k.total - k.missing;
        out.push({ c, r: n ? k.matched / n : 0, dev: k.avgDev });
      }
    }
    return out.filter((x) => x.r >= 0.5).sort((a, b) => b.r - a.r || a.dev - b.dev || b.c.fit.coverage - a.c.fit.coverage).slice(0, keep).map((x) => x.c);
  };

  const result = (): Suggestion | null => {
    const { best, confident, alternatives } = decide(scored);
    if (!best) return null;
    const s = scored.find((x) => x.symbol === best.symbol)!;
    const type = s.cand.hit.type;
    const isKnown = known?.symbol === best.symbol;
    return {
      alias, symbol: best.symbol, name: best.name, isin: isKnown ? known!.isin : s.cand.hit.isin || isin, fund: isKnown ? known!.fund : s.cand.hit.fund ?? null,
      type: type === 'EQUITY' ? 'Azione' : type === 'ETF' ? 'ETF' : type === 'MUTUALFUND' ? 'Fondo' : type,
      matched: best.check.matched, total: best.check.total, avgDev: best.check.avgDev, confident, source: s.cand.source, currency: s.currency, shift: best.check.shift,
      alternatives: alternatives.map((a) => ({ symbol: a.symbol, name: a.name, matched: a.check.matched, total: a.check.total, avgDev: a.check.avgDev })),
    };
  };

  const ordered = (tier: number) => [...pool.values()]
    .filter((c) => tierOf(c.hit.symbol) === tier && plausible(c) && c.fit.issuerOk && (c.source === 'known' || c.fit.coverage >= 0.34))
    .sort((a, b) => +(b.source === 'known') - +(a.source === 'known') || b.fit.coverage - a.fit.coverage || b.fit.score - a.fit.score);
  for (const tier of e.issuer ? [0, 1] : [0, 1, 2]) {
    await verify(await screen(ordered(tier).slice(0, 40), tier === 0 ? 12 : 8));
    const r = result();
    if (r?.confident) return r;
  }
  let r = result();
  if (r?.confident) return r;

  if (net.listings) {
    const isins = [...new Set([...pool.values()].filter((c) => c.hit.isin && good(c) && !scored.some((s) => s.symbol === c.hit.symbol && s.check.total))
      .sort((a, b) => b.fit.coverage - a.fit.coverage || b.fit.score - a.fit.score).map((c) => c.hit.isin!))].slice(0, 3);
    for (const id of isins) {
      const base = [...pool.values()].find((c) => c.hit.isin === id)!;
      const ls = await net.listings(id).catch(() => [] as Awaited<ReturnType<NonNullable<Net['listings']>>>);
      log(`justetf ${id}: ${ls.map((l) => `${l.mic}:${l.ticker}`).join(' ')}`);
      for (const l of ls) {
        const suf = MIC_SUFFIX[l.mic];
        if (!suf || !l.ticker || l.ticker === '-') continue;
        add({ symbol: l.ticker + suf, name: base.names[0] || base.hit.name, exchange: l.mic, type: base.hit.type, price: null, isin: id, fund: base.hit.fund });
      }
    }
    const fresh = [...pool.values()].filter((c) => c.hit.isin && isins.includes(c.hit.isin) && tierOf(c.hit.symbol) <= 1 && !scored.some((s) => s.symbol === c.hit.symbol));
    await verify(fresh.slice(0, 8));
    r = result();
    if (r?.confident) return r;
  }
  if (r || !e.issuer) return r;

  for (let start = 0; start < 500; start += 100) {
    const res = await net.lookup(e.issuer, start).catch(() => ({ hits: [] as Hit[], total: 0 }));
    log(`broad "${e.issuer}" @${start}: ${res.hits.length}/${res.total}`);
    for (const h of res.hits) add(h);
    if (start + 100 >= res.total) break;
  }
  const wide = [...pool.values()].filter((c) => tierOf(c.hit.symbol) <= 1 && good(c) && plausible(c) && !scored.some((s) => s.symbol === c.hit.symbol))
    .sort((a, b) => b.fit.coverage - a.fit.coverage || b.fit.score - a.fit.score);
  await verify(await screen(wide.slice(0, 40), 6));
  return result();
}
