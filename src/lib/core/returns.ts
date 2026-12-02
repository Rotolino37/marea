// Rendimenti per anno: time-weighted (indipendente da quando versi), money-weighted (XIRR, tiene conto di quando versi), reale.
import type { SeriesPoint } from './engine';
import { xirr } from './plan';

export interface YearReturn { year: number; twr: number | null; mwr: number | null; real: number | null; partial: boolean }

export function yearlyReturns(s: SeriesPoint[], inflation = 2): { years: YearReturn[]; twrAnn: number | null; mwr: number | null; twrTotal: number | null } {
  if (s.length < 2) return { years: [], twrAnn: null, mwr: null, twrTotal: null };
  const years: YearReturn[] = [];
  let growth = 1, total = 1, start = 0;
  const flush = (end: number) => {
    const y = +s[start].d.slice(0, 4);
    const seg = s.slice(start, end + 1);
    const prevPt = start > 0 ? s[start - 1] : null;
    const flows: { d: string; v: number }[] = [];
    if (prevPt && prevPt.value > 0) flows.push({ d: prevPt.d, v: -prevPt.value });
    for (let i = 0; i < seg.length; i++) {
      const prevInv = i ? seg[i - 1].invested : prevPt ? prevPt.invested : 0;
      const f = seg[i].invested - prevInv;
      if (Math.abs(f) > 0.005) flows.push({ d: seg[i].d, v: -f });
    }
    const last = seg[seg.length - 1];
    flows.push({ d: last.d, v: last.value });
    const firstD = flows[0]?.d;
    const days = firstD ? (Date.parse(last.d) - Date.parse(firstD)) / 864e5 : 0;
    // XIRR annualizza: per un anno parziale riporto il rendimento al periodo effettivo
    const m = flows.length > 1 && days > 20 ? xirr(flows) : null;
    const mwr = m == null ? null : (Math.pow(1 + m / 100, Math.min(1, days / 365.25)) - 1) * 100;
    const twr = (growth - 1) * 100;
    const partial = !s[start].d.endsWith('-01-01') && start === 0 || end === s.length - 1;
    years.push({ year: y, twr, mwr, real: ((1 + twr / 100) / (1 + (inflation / 100) * Math.min(1, days / 365.25)) - 1) * 100, partial });
    growth = 1;
  };
  for (let i = 1; i < s.length; i++) {
    const a = s[i - 1], b = s[i];
    if (a.d.slice(0, 4) !== b.d.slice(0, 4)) { flush(i - 1); start = i; }
    const flow = b.invested - a.invested;
    if (a.value > 0.5) { const r = (b.value - flow) / a.value; if (Number.isFinite(r) && r > 0) { growth *= r; total *= r; } }
  }
  flush(s.length - 1);
  const yrs = (s[s.length - 1].t - s[0].t) / (365.25 * 864e5);
  const allFlows = s.map((p, i) => ({ d: p.d, v: -(p.invested - (i ? s[i - 1].invested : 0)) })).filter((f) => Math.abs(f.v) > 0.005);
  allFlows.push({ d: s[s.length - 1].d, v: s[s.length - 1].value });
  return {
    years: years.reverse(),
    twrTotal: (total - 1) * 100,
    twrAnn: yrs >= 1 ? (Math.pow(total, 1 / yrs) - 1) * 100 : null,
    mwr: allFlows.length > 1 && yrs > 0.1 ? xirr(allFlows) : null,
  };
}
