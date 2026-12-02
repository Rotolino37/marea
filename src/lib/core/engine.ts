// Motore di calcolo: posizioni al prezzo medio di carico, serie storica, guadagni e imposte stimate.
import { taxSub } from './classify';
import type { AliasLink, Instrument, Quote, Tx } from './types';

export type Series = [string, number][]; // [YYYY-MM-DD, chiusura] ordinata

export interface MarketData {
  history: Record<string, Series>;      // per simbolo, nella valuta di quotazione
  quotes: Record<string, Quote>;
  currencyOf: (inst: Instrument) => string; // valuta di quotazione effettiva
  splits?: Record<string, Record<string, number>>; // simbolo → data → rapporto (4 = 1 azione diventa 4)
}

export interface Position {
  key: string;
  inst: Instrument | null;
  aliases: string[];
  name: string;
  symbol: string | null;
  qty: number;
  cost: number;          // costo residuo in EUR
  avg: number;           // PMC in EUR
  realized: number;
  price: number;         // EUR
  prev: number | null;   // chiusura precedente in EUR
  priceLocal: number | null;
  currency: string;      // valuta di quotazione
  priceState: 'live' | 'stale' | 'manual' | 'trade' | 'missing' | 'unmapped';
  value: number; gain: number; gainPct: number; dayPct: number | null; dayChange: number; weight: number;
  trades: Tx[];
  first: string; last: string;
  marks: Series;         // prezzi impliciti delle operazioni, per strumenti senza quotazione
}

export interface SeriesPoint { d: string; t: number; value: number; invested: number; gain: number; holdings: number; traded: number }

export interface PortfolioResult {
  txs: Tx[];
  positions: Position[];
  closed: Position[];
  series: SeriesPoint[];
  cash: number; invested: number; value: number; valueHoldings: number;
  gain: number; gainPct: number; unrealized: number; realized: number;
  taxRate: number; taxEstimate: number; net: number;
  dividends: number; interest: number; fees: number; other: number; taxes: Record<string, number>;
  dayChange: number; dayPct: number;
  hasCashFlows: boolean;
  deposits: { d: string; amount: number }[];
}

export const dayMs = 864e5;
export const toMs = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
export const fromMs = (t: number) => new Date(t).toISOString().slice(0, 10);
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** Ultimo valore con data <= d (ricerca binaria). */
export function valueAt(series: Series | undefined, d: string): number | null {
  if (!series || !series.length || series[0][0] > d) return null;
  let lo = 0, hi = series.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (series[m][0] <= d) lo = m; else hi = m - 1; }
  return series[lo][1];
}

export const fxSymbol = (cur: string) => `EUR${cur === 'GBp' || cur === 'GBX' ? 'GBP' : cur}=X`;

/** Conversione in EUR di un prezzo in valuta `cur` (GBp = pence). d=null: cambio attuale. */
export function toEur(price: number, cur: string | null, md: MarketData, d: string | null): number {
  if (!cur || cur === 'EUR') return price;
  let p = price;
  if (cur === 'GBp' || cur === 'GBX') p = p / 100;
  const sym = fxSymbol(cur);
  const fx = d == null ? md.quotes[sym]?.price ?? valueAt(md.history[sym], '9999') : valueAt(md.history[sym], d) ?? md.quotes[sym]?.price;
  return fx ? p / fx : p;
}

export function computePortfolio(
  allTx: Tx[], aliases: AliasLink[], instruments: Instrument[], md: MarketData,
  opts: { accountId?: number | 'all'; taxRate: number; until?: string },
): PortfolioResult {
  const rate = opts.taxRate / 100;
  const txs = allTx
    .filter((t) => (opts.accountId == null || opts.accountId === 'all' || t.account_id === opts.accountId) && t.kind !== 'ignore')
    .slice()
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.ord - b.ord));
  const aliasInst = new Map(aliases.map((a) => [a.alias, a.instrument_id]));
  const instById = new Map(instruments.map((i) => [i.id, i]));
  const pos = new Map<string, Position>();

  const getPos = (t: Tx): Position => {
    const iid = t.alias ? aliasInst.get(t.alias) : null;
    const key = iid ? `i${iid}` : `a:${t.alias || t.isin || '?'}`;
    let p = pos.get(key);
    if (!p) {
      const inst = iid ? instById.get(iid) || null : null;
      p = {
        key, inst, aliases: [], name: inst ? inst.name || inst.symbol : t.alias || t.isin || 'Titolo', symbol: inst?.symbol || null,
        qty: 0, cost: 0, avg: 0, realized: 0, price: 0, prev: null, priceLocal: null, currency: 'EUR', priceState: 'trade',
        value: 0, gain: 0, gainPct: 0, dayPct: null, dayChange: 0, weight: 0, trades: [], first: t.date, last: t.date, marks: [],
      };
      pos.set(key, p);
    }
    if (t.alias && !p.aliases.includes(t.alias)) p.aliases.push(t.alias);
    return p;
  };

  const res: PortfolioResult = {
    txs, positions: [], closed: [], series: [], cash: 0, invested: 0, value: 0, valueHoldings: 0, gain: 0, gainPct: 0,
    unrealized: 0, realized: 0, taxRate: opts.taxRate, taxEstimate: 0, net: 0, dividends: 0, interest: 0, fees: 0, other: 0,
    taxes: {}, dayChange: 0, dayPct: 0, hasCashFlows: txs.some((t) => t.kind === 'deposit' || t.kind === 'withdrawal'), deposits: [],
  };
  if (!txs.length) return res;

  const priceAt = (p: Position, d: string): number => {
    if (p.inst) {
      const v = valueAt(md.history[p.inst.symbol], d);
      if (v != null) return toEur(v, md.currencyOf(p.inst), md, d);
    }
    return valueAt(p.marks, d) ?? 0;
  };

  let cash = 0, invested = 0, tradeCash = 0;
  const mark = (p: Position, d: string, unit: number) => {
    const m = p.marks[p.marks.length - 1];
    if (m && m[0] === d) m[1] = (m[1] + unit) / 2; else p.marks.push([d, unit]);
  };
  const apply = (t: Tx) => {
    cash += t.amount;
    let k = t.kind;
    if ((k === 'buy' || k === 'sell') && !(t.quantity && t.quantity > 0)) k = 'other';
    switch (k) {
      case 'deposit': case 'withdrawal':
        invested += t.amount;
        if (t.kind === 'deposit') res.deposits.push({ d: t.date, amount: t.amount });
        break;
      case 'buy': {
        const p = getPos(t), q = t.quantity!;
        p.qty += q; p.cost += -t.amount; tradeCash += t.amount; p.last = t.date; p.trades.push(t);
        mark(p, t.date, -t.amount / q); break;
      }
      case 'sell': {
        const p = getPos(t), q = t.quantity!;
        const avg = p.qty > 1e-9 ? p.cost / p.qty : 0;
        const r = t.amount - avg * q;
        p.cost -= avg * q; p.qty -= q; p.realized += r; res.realized += r; tradeCash += t.amount;
        if (p.qty < 1e-6) { p.qty = 0; p.cost = 0; }
        p.last = t.date; p.trades.push(t); mark(p, t.date, t.amount / q); break;
      }
      case 'dividend': res.dividends += t.amount; break;
      case 'interest': res.interest += t.amount; break;
      case 'tax': { const s = taxSub(`${t.description} ${t.full_desc || ''}`); res.taxes[s] = (res.taxes[s] || 0) + t.amount; break; }
      case 'fee': res.fees += t.amount; break;
      default: res.other += t.amount;
    }
  };

  const end = opts.until || today();
  let ti = 0;
  for (let t = toMs(txs[0].date), e = toMs(end); t <= e; t += dayMs) {
    const d = fromMs(t);
    while (ti < txs.length && txs[ti].date <= d) apply(txs[ti++]);
    if (md.splits) for (const p of pos.values()) {
      const r = p.inst && p.qty > 0 ? md.splits[p.inst.symbol]?.[d] : undefined;
      if (r && r > 0) p.qty *= r;
    }
    let v = 0;
    for (const p of pos.values()) if (p.qty > 0) v += p.qty * priceAt(p, d);
    const inv = res.hasCashFlows ? invested : -tradeCash;
    const value = (res.hasCashFlows ? cash : 0) + v;
    res.series.push({ d, t, value, invested: inv, gain: value - inv, holdings: v, traded: -tradeCash });
  }
  while (ti < txs.length) apply(txs[ti++]);

  res.cash = res.hasCashFlows ? cash : 0;
  res.invested = res.hasCashFlows ? invested : -tradeCash;

  let value = 0, unreal = 0, day = 0;
  for (const p of pos.values()) {
    if (p.qty <= 0) { res.closed.push(p); continue; }
    let price: number | null = null, prev: number | null = null;
    if (p.inst) {
      const cur = md.currencyOf(p.inst);
      p.currency = cur;
      const q = md.quotes[p.inst.symbol];
      if (q && q.price != null) {
        p.priceLocal = q.price;
        price = toEur(q.price, cur, md, null);
        prev = q.prevClose != null ? toEur(q.prevClose, cur, md, null) : null;
        p.priceState = q.source === 'cache' ? 'stale' : q.source === 'manual' ? 'manual' : 'live';
      } else if (p.inst.manual_price != null) {
        price = p.inst.manual_price; p.priceState = 'manual';
      } else {
        const h = md.history[p.inst.symbol];
        if (h?.length) { p.priceLocal = h[h.length - 1][1]; price = toEur(p.priceLocal, cur, md, null); p.priceState = 'stale'; }
      }
    }
    if (price == null) { price = p.marks.length ? p.marks[p.marks.length - 1][1] : 0; p.priceState = p.inst ? 'missing' : 'unmapped'; }
    p.price = price; p.prev = prev;
    p.value = p.qty * price; p.avg = p.cost / p.qty; p.gain = p.value - p.cost; p.gainPct = p.cost ? (p.gain / p.cost) * 100 : 0;
    p.dayPct = prev ? (price / prev - 1) * 100 : null; p.dayChange = prev ? p.qty * (price - prev) : 0;
    value += p.value; unreal += p.gain; day += p.dayChange;
    res.positions.push(p);
  }
  res.positions.sort((a, b) => b.value - a.value);
  res.positions.forEach((p) => (p.weight = value ? (p.value / value) * 100 : 0));
  res.valueHoldings = value; res.unrealized = unreal; res.dayChange = day;
  res.value = res.cash + value;
  res.gain = res.value - res.invested;
  res.gainPct = res.invested ? (res.gain / res.invested) * 100 : 0;
  res.taxEstimate = res.positions.reduce((s, p) => s + Math.max(0, p.gain), 0) * rate;
  res.net = res.gain - res.taxEstimate;
  res.dayPct = value - day ? (day / (value - day)) * 100 : 0;
  const last = res.series[res.series.length - 1];
  if (last && last.d === today()) { last.value = res.value; last.gain = res.gain; last.invested = res.invested; last.holdings = res.valueHoldings; }
  return res;
}

/** Rendimenti per periodo da una serie di chiusure. */
export function periodReturns(series: Series): { label: string; value: number | null }[] {
  if (!series.length) return [];
  const last = series[series.length - 1];
  const at = (d: string) => valueAt(series, d);
  const back = (days: number) => fromMs(toMs(last[0]) - days * dayMs);
  const r = (from: number | null) => (from ? (last[1] / from - 1) * 100 : null);
  const ytd = valueAt(series, `${+last[0].slice(0, 4) - 1}-12-31`);
  return [
    { label: '1 mese', value: r(at(back(30))) },
    { label: '3 mesi', value: r(at(back(91))) },
    { label: '6 mesi', value: r(at(back(182))) },
    { label: 'Da inizio anno', value: r(ytd) },
    { label: '1 anno', value: r(at(back(365))) },
    { label: '3 anni', value: r(at(back(1095))) },
    { label: '5 anni', value: r(at(back(1826))) },
  ];
}

/** Rendimento per anno solare (dal 31/12 precedente all'ultima chiusura dell'anno). */
export function calendarReturns(series: Series): { year: number; value: number }[] {
  if (series.length < 2) return [];
  const out: { year: number; value: number }[] = [];
  const y0 = +series[0][0].slice(0, 4), y1 = +series[series.length - 1][0].slice(0, 4);
  for (let y = y1; y >= y0; y--) {
    const start = valueAt(series, `${y - 1}-12-31`) ?? (y === y0 ? series[0][1] : null);
    const end = valueAt(series, `${y}-12-31`);
    if (start && end) out.push({ year: y, value: (end / start - 1) * 100 });
  }
  return out;
}
