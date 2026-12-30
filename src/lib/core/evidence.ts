import { businessDaysBack, priceRange, tokens, type Bar, type NameFit, type TradePoint } from './recognize';

export type SignalKey = 'prices' | 'isin' | 'name' | 'policy' | 'hedge' | 'currency' | 'exchange' | 'volume' | 'age' | 'ter';
export interface Signal { key: SignalKey; state: 'ok' | 'bad'; weight: number; a?: number | string; b?: number | string; hard?: boolean }

export type Policy = 'acc' | 'dist';
export interface Traits { policy: Policy | null; hedged: boolean; currency: string | null }

const ACC = /^(acc|accum|accumulating|accumulation|capitalisation|cap|thes|thesaurierend|\d?c{1,2})$/;
const DIST = /^(dist|dis|distr|distributing|distribution|inc|ausschuttend|\d?d)$/;
const HEDGE = /^(hdg|hedg|hedged|eurh|usdh|gbph|chfh)$/;
const CCY = /^(usd|eur|gbp|chf|jpy)$/;
const INDEX = /^(msci|sto|stoxx|stx|ftse)$/;

export function traits(text: string): Traits {
  const tk = tokens(text.replace(/\bqta[\s\S]*$/i, ''));
  let policy: Policy | null = null, currency: string | null = null, hedged = false;
  tk.forEach((w, i) => {
    const prev = tk[i - 1] ?? '';
    if (HEDGE.test(w) || (w === 'h' && i === tk.length - 1 && i > 1)) hedged = true;
    else if ((w === 'ac' && !INDEX.test(prev)) || (i > 0 && ACC.test(w) && w !== 'c')) policy = 'acc';
    else if (i > 0 && DIST.test(w) && w !== 'd') policy = 'dist';
    else if (CCY.test(w) && !INDEX.test(prev)) currency = w.toUpperCase();
  });
  return { policy, hedged, currency };
}

export function validIsin(raw: string | null | undefined): boolean {
  const s = (raw || '').trim().toUpperCase();
  if (!/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(s)) return false;
  const digits = [...s].map((c) => (/\d/.test(c) ? c : String(c.charCodeAt(0) - 55))).join('');
  let sum = 0;
  for (let i = digits.length - 1, alt = false; i >= 0; i--, alt = !alt) {
    let n = +digits[i];
    if (alt) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
  }
  return sum % 10 === 0;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const HIT = 0.96;

export interface PriceEvidence { logit: number; chance: number; before: number; heavy: number }

export function priceEvidence(trades: TradePoint[], bars: Bar[], shift: number, opts: { splits?: { date: string; ratio: number }[]; fx?: (d: string) => number | null } = {}): PriceEvidence {
  const splits = opts.splits || [];
  const real = bars.filter((b) => !(b.v === 0 && b.o === b.c && b.h === b.l));
  const at = new Map(real.map((b, i) => [b.d, i]));
  let logit = 0, chance = 0, n = 0, before = 0, heavy = 0;
  for (const t of trades) {
    const day = shift ? businessDaysBack(t.date, shift) : t.date;
    const i = at.get(day);
    if (i == null) { if (real.length && day < real[0].d) before++; continue; }
    const fx = opts.fx ? opts.fx(day) : 1;
    if (!fx) continue;
    const k = splits.filter((s) => s.date > day).reduce((a, s) => a * s.ratio, 1);
    const [lo0, hi0] = priceRange(t);
    const lo = (lo0 * k) / fx, hi = (hi0 * k) / fx, tol = opts.fx ? 0.01 : 0.003;
    const fits = (b: Bar) => hi >= b.l * (1 - tol) && lo <= b.h * (1 + tol);
    let seen = 0, same = 0;
    for (let j = Math.max(0, i - 85); j < Math.min(real.length, i + 86); j++) if (Math.abs(j - i) > 1) { seen++; if (fits(real[j])) same++; }
    const p0 = clamp((same + 1) / (seen + 2), 0.02, 0.98);
    logit += fits(real[i]) ? Math.log(HIT / p0) : Math.log((1 - HIT) / (1 - p0));
    chance += p0; n++;
    const v = real[i].v;
    if (v && t.qty * k > v * 1.05) heavy++;
  }
  return { logit: clamp(logit, -14, 14), chance: n ? chance / n : 1, before, heavy };
}

export interface Known {
  alias: Traits; isin: string | null; exchange: string | null; prefer: string[]; currency: string | null; ter: number | null; hasName: boolean;
}
export interface Subject {
  suffix: string; names: string[]; isin: string | null; fund: string | null; ter: number | null; fit: NameFit; prices: PriceEvidence; matched: number; judged: number;
}

export function weigh(k: Known, s: Subject): Signal[] {
  const out: Signal[] = [];
  const add = (key: SignalKey, ok: boolean, weight: number, extra: Partial<Signal> = {}) => out.push({ key, state: ok ? 'ok' : 'bad', weight, ...extra });
  add('prices', s.judged > 0 && s.matched / s.judged >= 0.8, s.prices.logit, { a: s.matched, b: s.judged });
  if (k.isin && s.isin) { const same = k.isin.toUpperCase() === s.isin.toUpperCase(); add('isin', same, same ? 10 : -12, { a: s.isin, hard: !same }); }
  if (k.hasName) add('name', s.fit.issuerOk && s.fit.coverage >= 0.5, clamp((s.fit.coverage - 0.5) * 8, -4, 4) + (s.fit.issuerOk ? 1 : -6), { a: Math.round(s.fit.coverage * 100) });
  const label = s.names.map(traits);
  const policy = label.find((x) => x.policy)?.policy ?? null;
  if (k.alias.policy && policy) { const same = k.alias.policy === policy; add('policy', same, same ? 1.6 : -4, { a: policy }); }
  const hedged = label.some((x) => x.hedged);
  if (k.alias.hedged || hedged) { const same = k.alias.hedged === hedged; add('hedge', same, same ? 2 : k.alias.hedged ? -4 : -1.5); }
  const cur = s.fund ?? label.find((x) => x.currency)?.currency ?? null;
  const want = k.currency ?? k.alias.currency;
  if (want && cur) { const same = want === cur; add('currency', same, same ? 0.8 : k.currency ? -3 : -1.2, { a: cur }); }
  if (k.exchange != null) { const same = k.exchange === s.suffix; add('exchange', same, same ? 3 : -3); }
  else if (k.prefer.includes(s.suffix)) add('exchange', true, 1.5);
  if (s.prices.heavy) add('volume', false, -Math.min(2, s.prices.heavy * 0.7), { a: s.prices.heavy });
  if (s.prices.before) add('age', false, -Math.min(6, 2 * s.prices.before), { a: s.prices.before });
  if (k.ter != null && s.ter != null) { const same = Math.abs(k.ter - s.ter) <= 0.011; add('ter', same, same ? 2 : -3, { a: s.ter }); }
  return out;
}

export const logitOf = (list: Signal[]) => list.reduce((a, s) => a + s.weight, 0);

const NONE = 3;
export function posterior(best: number, rivals: number[]): number {
  const all = [best, NONE, ...rivals];
  const top = Math.max(...all);
  return Math.exp(best - top) / all.reduce((a, x) => a + Math.exp(x - top), 0);
}
