// Zainetto fiscale (stima): minusvalenze compensabili per il regime italiano.
// Plusvalenze su ETF e fondi: redditi di capitale, tassate subito e NON compensabili.
// Minusvalenze su qualsiasi titolo e plusvalenze su azioni: redditi diversi, compensabili entro il 31/12 del quarto anno successivo.
import type { PortfolioResult } from './engine';

export interface Credit { year: number; amount: number; left: number; expires: number }
export interface Event { date: string; name: string; pl: number; kind: 'etf' | 'stock'; used: number }

const isStock = (type: string | null | undefined) => /azion|equity|stock/i.test(type || '');

export function taxBag(r: PortfolioResult, splits: Record<string, Record<string, number>> = {}, now = new Date()) {
  const events: Event[] = [];
  for (const p of [...r.positions, ...r.closed]) {
    let qty = 0, cost = 0, last = '';
    const sp = p.symbol ? splits[p.symbol] || {} : {};
    const trades = p.trades.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.ord - b.ord));
    for (const t of trades) {
      for (const [d, ratio] of Object.entries(sp)) if (d > last && d <= t.date && ratio > 0) qty *= ratio;
      last = t.date;
      const q = t.quantity || 0;
      if (t.kind === 'buy') { qty += q; cost += -t.amount; }
      else if (t.kind === 'sell' && qty > 1e-9) {
        const basis = (cost * Math.min(q, qty)) / qty;
        events.push({ date: t.date, name: p.name, pl: t.amount - basis, kind: isStock(p.inst?.type) ? 'stock' : 'etf', used: 0 });
        cost -= basis; qty -= q; if (qty < 1e-6) { qty = 0; cost = 0; }
      }
    }
  }
  events.sort((a, b) => (a.date < b.date ? -1 : 1));
  const credits: Credit[] = [];
  let taxableStockGains = 0;
  for (const e of events) {
    const y = +e.date.slice(0, 4);
    if (e.pl < 0) { credits.push({ year: y, amount: -e.pl, left: -e.pl, expires: y + 4 }); continue; }
    if (e.kind === 'etf') continue; // reddito di capitale: niente compensazione
    let gain = e.pl;
    for (const c of credits) {
      if (gain <= 0) break;
      if (c.left <= 0 || c.expires < y) continue;
      const use = Math.min(c.left, gain);
      c.left -= use; gain -= use; e.used += use;
    }
    taxableStockGains += gain;
  }
  const yNow = now.getFullYear();
  const live = credits.filter((c) => c.left > 0.005 && c.expires >= yNow);
  return {
    events,
    credits: live,
    available: live.reduce((s, c) => s + c.left, 0),
    expired: credits.filter((c) => c.left > 0.005 && c.expires < yNow).reduce((s, c) => s + c.left, 0),
    etfGains: events.filter((e) => e.kind === 'etf' && e.pl > 0).reduce((s, e) => s + e.pl, 0),
    taxableStockGains,
  };
}
