// Costi annui stimati: TER dei fondi, imposta di bollo, commissioni degli ultimi 12 mesi.
import type { PortfolioResult } from './engine';
import type { Instrument } from './types';

/** TER indicativi di ETF diffusi (per ISIN), da verificare sul KID: si possono correggere in Strumenti. */
export const KNOWN_TER: Record<string, number> = {
  IE00BJ0KDR00: 0.07, // Xtrackers MSCI USA 1C
  LU0328475792: 0.2, // Xtrackers Stoxx Europe 600 1C
  IE00BTJRMP35: 0.18, // Xtrackers MSCI Emerging Markets 1C
  IE00B4L5Y983: 0.2, // iShares Core MSCI World
  IE00B5BMR087: 0.07, // iShares Core S&P 500
  IE00BKM4GZ66: 0.18, // iShares Core MSCI EM IMI
  IE00BDBRDM35: 0.1, // iShares Core Global Aggregate Bond EUR Hedged
  IE00B579F325: 0.12, // Invesco Physical Gold
};

export const STAMP_DUTY = 0.2; // imposta di bollo annua sul valore dei prodotti finanziari, %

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
  const fees = -r.txs.filter((t) => t.kind === 'fee' && t.date >= since).reduce((s, t) => s + t.amount, 0);
  const total = ter + stamp + Math.max(0, fees);
  return { ter, stamp, fees: Math.max(0, fees), total, pct: r.valueHoldings ? (total / r.valueHoldings) * 100 : 0, missing: r.valueHoldings - covered > 1 };
}
