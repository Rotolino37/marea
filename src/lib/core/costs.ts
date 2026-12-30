import type { PortfolioResult } from './engine';
import type { Instrument } from './types';

export const KNOWN_TER: Record<string, number> = {
  IE00BJ0KDR00: 0.07,
  LU0328475792: 0.2,
  IE00BTJRMP35: 0.18,
  IE00B4L5Y983: 0.2,
  IE00B5BMR087: 0.07,
  IE00BKM4GZ66: 0.18,
  IE00BDBRDM35: 0.1,
  IE00B579F325: 0.12,
};

export const STAMP_DUTY = 0.2;

export const terOf = (inst: Instrument | null | undefined): number | null =>
  inst ? inst.ter ?? (inst.isin ? KNOWN_TER[inst.isin.toUpperCase()] ?? null : null) : null;

export function annualCosts(r: PortfolioResult, asOf = Date.now()) {
  let ter = 0, covered = 0;
  for (const p of r.positions) {
    const x = terOf(p.inst);
    if (x != null) { ter += (p.value * x) / 100; covered += p.value; }
  }
  const stamp = (r.valueHoldings * STAMP_DUTY) / 100;
  const since = new Date(asOf - 365 * 864e5).toISOString().slice(0, 10);
  const fees = r.txs.filter((t) => t.date >= since).reduce((s, t) => s + (t.kind === 'fee' ? -t.amount : (t.kind === 'buy' || t.kind === 'sell') && t.fee != null ? Math.abs(t.fee) : 0), 0);
  const total = ter + stamp + Math.max(0, fees);
  return { ter, stamp, fees: Math.max(0, fees), total, pct: r.valueHoldings ? (total / r.valueHoldings) * 100 : 0, missing: r.valueHoldings - covered > 1 };
}
