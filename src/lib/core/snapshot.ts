// Fotografia del portafoglio per il connettore MCP locale (letta da `marea --mcp`).
import type { PortfolioResult } from './engine';
import { today } from './engine';
import { xirr } from './plan';

const r2 = (v: number) => Math.round(v * 100) / 100;

export function buildSnapshot(r: PortfolioResult, version: string, taxRate: number) {
  const s = r.series;
  const monthly: { month: string; value: number; invested: number; gain: number }[] = [];
  for (let i = 0; i < s.length; i++) {
    const m = s[i].d.slice(0, 7);
    if (i === s.length - 1 || s[i + 1].d.slice(0, 7) !== m) monthly.push({ month: m, value: r2(s[i].value), invested: r2(s[i].invested), gain: r2(s[i].gain) });
  }
  const years: { year: number; start_value: number; end_value: number; net_deposits: number; gain: number }[] = [];
  let prev = { value: 0, invested: 0 };
  for (let i = 0; i < s.length; i++) {
    const y = +s[i].d.slice(0, 4);
    if (i === s.length - 1 || +s[i + 1].d.slice(0, 4) !== y) {
      const dep = s[i].invested - prev.invested;
      years.push({ year: y, start_value: r2(prev.value), end_value: r2(s[i].value), net_deposits: r2(dep), gain: r2(s[i].value - prev.value - dep) });
      prev = { value: s[i].value, invested: s[i].invested };
    }
  }
  const flows = r.deposits.map((d) => ({ d: d.d, v: -d.amount }));
  if (flows.length && r.value > 0) flows.push({ d: today(), v: r.value });
  const irr = flows.length > 1 ? xirr(flows) : null;
  const owner = new Map<number, (typeof r.positions)[number]>();
  for (const p of [...r.positions, ...r.closed]) for (const x of p.trades) owner.set(x.id, p);

  return {
    generated_at: new Date().toISOString(),
    app_version: version,
    currency: 'EUR',
    summary: {
      value: r2(r.value), holdings: r2(r.valueHoldings), cash: r2(r.cash), invested_net: r2(r.invested),
      gain: r2(r.gain), gain_pct: r2(r.gainPct), unrealized: r2(r.unrealized), realized: r2(r.realized),
      tax_rate: taxRate, tax_estimate: r2(r.taxEstimate), value_after_tax: r2(r.net),
      day_change: r2(r.dayChange), day_pct: r2(r.dayPct), dividends: r2(r.dividends), interest: r2(r.interest), fees: r2(r.fees),
      money_weighted_return_pct: irr != null && Number.isFinite(irr) ? r2(irr) : null,
      positions: r.positions.length, first_date: s[0]?.d ?? null,
    },
    positions: r.positions.map((p) => ({
      name: p.name, symbol: p.symbol, isin: p.inst?.isin ?? null, type: p.inst?.type ?? null, exchange_currency: p.currency, fund_currency: p.inst?.fund_currency ?? null,
      quantity: p.qty, avg_cost: r2(p.avg), cost: r2(p.cost), price: r2(p.price), price_local: p.priceLocal, price_state: p.priceState,
      value: r2(p.value), gain: r2(p.gain), gain_pct: r2(p.gainPct), weight_pct: r2(p.weight * 100), day_pct: p.dayPct == null ? null : r2(p.dayPct),
      realized: r2(p.realized), first_trade: p.first, last_trade: p.last,
    })),
    closed_positions: r.closed.map((p) => ({ name: p.name, symbol: p.symbol, realized: r2(p.realized), first_trade: p.first, last_trade: p.last })),
    transactions: r.txs.map((t) => {
      const pos = owner.get(t.id);
      return { date: t.date, kind: t.kind, name: pos?.name ?? t.alias ?? null, symbol: pos?.symbol ?? null, isin: t.isin, quantity: t.quantity, price: t.price,
        amount: r2(t.amount), currency: t.currency, text: t.description };
    }),
    performance: { monthly, years },
  };
}
