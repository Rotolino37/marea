import type { PortfolioResult, SeriesPoint } from './engine';
import type { Tx } from './types';

export type PeriodKey = 'all' | 'ytd' | '12m' | `y${number}`;
export interface Period { key: PeriodKey; from: string | null; to: string }

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayBefore = (d: string) => new Date(Date.parse(d) - 864e5).toISOString().slice(0, 10);

export function periodRange(key: PeriodKey, now = new Date()): Period {
  const to = iso(now);
  if (key === 'ytd') return { key, from: `${now.getFullYear()}-01-01`, to };
  if (key === '12m') return { key, from: iso(new Date(now.getTime() - 365 * 864e5)), to };
  if (/^y\d{4}$/.test(key)) { const y = +key.slice(1); return { key, from: `${y}-01-01`, to: y === now.getFullYear() ? to : `${y}-12-31` }; }
  return { key: 'all', from: null, to };
}

export const inPeriod = (p: Period, d: string) => (p.from == null || d >= p.from) && d <= p.to;

function at(s: SeriesPoint[], d: string): SeriesPoint | null {
  let best: SeriesPoint | null = null;
  for (const x of s) { if (x.d <= d) best = x; else break; }
  return best;
}

export interface PeriodStats {
  txs: Tx[]; deposits: number; withdrawals: number; dividends: number; interest: number; fees: number; tradeFees: number; taxes: number;
  bought: number; sold: number; startValue: number; endValue: number; flows: number; gain: number;
}

export function periodStats(r: PortfolioResult, p: Period): PeriodStats {
  const txs = r.txs.filter((t) => inPeriod(p, t.date));
  const sum = (k: Tx['kind']) => txs.filter((t) => t.kind === k).reduce((s, t) => s + t.amount, 0);
  const s0 = p.from ? at(r.series, dayBefore(p.from)) : null;
  const s1 = at(r.series, p.to) ?? r.series[r.series.length - 1] ?? null;
  const startValue = s0?.value ?? 0, endValue = s1 ? (p.to >= (r.series[r.series.length - 1]?.d ?? '') ? r.value : s1.value) : r.value;
  const flows = (s1?.invested ?? r.invested) - (s0?.invested ?? 0);
  return {
    txs, deposits: sum('deposit'), withdrawals: sum('withdrawal'), dividends: sum('dividend'), interest: sum('interest'), fees: -sum('fee'),
    tradeFees: txs.filter((t) => (t.kind === 'buy' || t.kind === 'sell') && t.fee != null).reduce((s, t) => s + Math.abs(t.fee!), 0),
    taxes: -sum('tax'), bought: -sum('buy'), sold: sum('sell'), startValue, endValue, flows, gain: endValue - startValue - flows,
  };
}

export interface YearCost { year: number; tradeFees: number; fees: number; taxes: number; dividends: number; interest: number }
export function costsByYear(r: PortfolioResult): YearCost[] {
  const m = new Map<number, YearCost>();
  for (const t of r.txs) {
    const y = +t.date.slice(0, 4);
    const c = m.get(y) || { year: y, tradeFees: 0, fees: 0, taxes: 0, dividends: 0, interest: 0 };
    if ((t.kind === 'buy' || t.kind === 'sell') && t.fee != null) c.tradeFees += Math.abs(t.fee);
    else if (t.kind === 'fee') c.fees -= t.amount;
    else if (t.kind === 'tax') c.taxes -= t.amount;
    else if (t.kind === 'dividend') c.dividends += t.amount;
    else if (t.kind === 'interest') c.interest += t.amount;
    m.set(y, c);
  }
  return [...m.values()].sort((a, b) => b.year - a.year);
}
