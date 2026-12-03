import type { Tx } from './types';

export interface DivEvent { date: string; amount: number }
export interface Upcoming { key: string; name: string; date: string; perShare: number; qty: number; total: number; estimated: true }

export function byYear(txs: Tx[]): { year: number; total: number; months: number[] }[] {
  const m = new Map<number, number[]>();
  for (const t of txs) if (t.kind === 'dividend') {
    const y = +t.date.slice(0, 4), mo = +t.date.slice(5, 7) - 1;
    const a = m.get(y) || Array(12).fill(0); a[mo] += t.amount; m.set(y, a);
  }
  return [...m.entries()].map(([year, months]) => ({ year, months, total: months.reduce((s, v) => s + v, 0) })).sort((a, b) => b.year - a.year);
}

export function cadence(ev: DivEvent[]): number | null {
  if (ev.length < 2) return null;
  const recent = ev.slice(-6);
  const gaps = recent.slice(1).map((e, i) => (Date.parse(e.date) - Date.parse(recent[i].date)) / 864e5).sort((a, b) => a - b);
  const g = gaps[Math.floor(gaps.length / 2)];
  for (const c of [30, 91, 182, 365]) if (Math.abs(g - c) <= c * 0.25) return c;
  return Math.round(g);
}

export function nextEvents(ev: DivEvent[], today: string, horizonDays = 365): DivEvent[] {
  const c = cadence(ev);
  if (!c || !ev.length) return [];
  const last = ev[ev.length - 1];
  const lastYear = ev.filter((e) => Date.parse(e.date) > Date.parse(last.date) - 370 * 864e5);
  const out: DivEvent[] = [];
  const end = Date.parse(today) + horizonDays * 864e5;
  for (let t = Date.parse(last.date) + c * 864e5, k = 0; t <= end && k < 24; t += c * 864e5, k++) {
    if (t < Date.parse(today)) continue;
    const d = new Date(t).toISOString().slice(0, 10);
    const same = lastYear.find((e) => Math.abs(((Date.parse(e.date) + 365 * 864e5) - t) / 864e5) < c / 2);
    out.push({ date: d, amount: same?.amount ?? last.amount });
  }
  return out;
}

export const trailing12 = (ev: DivEvent[], today: string) => ev.filter((e) => Date.parse(e.date) > Date.parse(today) - 365 * 864e5).reduce((s, e) => s + e.amount, 0);
