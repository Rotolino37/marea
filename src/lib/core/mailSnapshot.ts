import type { PortfolioResult } from './engine';

const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
export function mailSnapshot(r: PortfolioResult, mwr: number | null, currencyOf: (p: PortfolioResult['positions'][number]) => string | null) {
  return {
    value: r4(r.value), invested: r4(r.invested), cash: r4(r.cash), gain: r4(r.gain), gainPct: r4(r.gainPct), mwr: mwr == null ? null : r4(mwr),
    positions: r.positions.map((p) => ({ symbol: p.symbol, name: p.name, qty: p.qty, avg: r4(p.avg), price: r4(p.price), value: r4(p.value), currency: currencyOf(p) })),
  };
}
