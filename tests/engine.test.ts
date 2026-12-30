import { describe, expect, it } from 'vitest';
import { chronological } from '../src/lib/core/build';
import { annualCosts } from '../src/lib/core/costs';
import { computePortfolio, type MarketData } from '../src/lib/core/engine';
import { EXCHANGES, nextTradingDay } from '../src/lib/core/markets';
import { parseDate, parseNum, parseTime } from '../src/lib/core/parse';
import { moneyWeighted } from '../src/lib/core/planParams';
import { simulatePac } from '../src/lib/core/plan';
import { buildSnapshot } from '../src/lib/core/snapshot';
import type { ImportRow, Instrument, Tx } from '../src/lib/core/types';

let id = 0;
const tx = (o: Partial<Tx>): Tx => ({ id: ++id, account_id: 1, import_id: 1, date: '2024-01-02', value_date: null, amount: 0, currency: 'EUR', description: '', full_desc: null, kind: 'buy', alias: null, isin: null,
  quantity: null, price: null, fee: null, tax: null, ord: id, fingerprint: String(id), ...o });
const inst = (symbol: string, currency = 'EUR'): Instrument => ({ id: 1, symbol, name: symbol, isin: null, exchange: null, mic: null, currency, fund_currency: null, type: 'Azione', manual_price: null, manual_ts: null });
const link = [{ alias: 'A', instrument_id: 1, confirmed: 1 }];
const md = (o: Partial<MarketData>): MarketData => ({ history: {}, quotes: {}, currencyOf: (i) => i.currency || 'EUR', ...o });

describe('motore', () => {
  it('con prezzi rettificati per lo split il valore storico resta corretto', () => {
    const r = computePortfolio([tx({ amount: -1000, alias: 'A', quantity: 10 })], link, [inst('X.MI')],
      md({ history: { 'X.MI': [['2024-01-02', 25], ['2024-06-03', 25], ['2024-06-04', 26]] }, splits: { 'X.MI': { '2024-06-03': 4 } } }), { taxRate: 26, until: '2024-06-04' });
    expect(r.series[0].holdings).toBeCloseTo(1000, 6);
    expect(r.positions[0].qty).toBe(40);
  });
  it('un acquisto nel giorno dello split non viene moltiplicato', () => {
    const r = computePortfolio([tx({ date: '2024-06-03', amount: -250, alias: 'A', quantity: 10 })], link, [inst('X.MI')],
      md({ history: { 'X.MI': [['2024-06-03', 25]] }, splits: { 'X.MI': { '2024-06-03': 4 } } }), { taxRate: 26, until: '2024-06-04' });
    expect(r.positions[0].qty).toBe(10);
  });
  it('senza cambio non tratta i dollari come euro', () => {
    const r = computePortfolio([tx({ amount: -900, alias: 'A', quantity: 10 })], link, [inst('X', 'USD')],
      md({ quotes: { X: { symbol: 'X', price: 100, prevClose: 99, currency: 'USD', time: 1, source: 'yahoo' } } }), { taxRate: 26, until: '2024-01-03' });
    expect(r.positions[0].price).toBe(90);
    expect(r.positions[0].priceState).toBe('missing');
  });
  it('i prelievi entrano nel rendimento ponderato per il capitale', () => {
    const y = new Date().getFullYear() - 1;
    const txs = [tx({ kind: 'deposit', amount: 1000, date: `${y}-01-02` }), tx({ kind: 'withdrawal', amount: -500, date: `${y}-07-01` })];
    const m = moneyWeighted(computePortfolio(txs, [], [], md({}), { taxRate: 26 }));
    expect(Math.abs(m!)).toBeLessThan(0.01);
  });
  it('i pesi per il connettore sono percentuali', () => {
    const r = computePortfolio([tx({ amount: -100, alias: 'A', quantity: 1 })], link, [inst('X.MI')], md({}), { taxRate: 26 });
    expect(buildSnapshot(r, '1', 26).positions[0].weight_pct).toBe(100);
  });
  it('le commissioni di compravendita entrano nel costo annuo', () => {
    const now = Date.parse('2026-06-01');
    const c = annualCosts({ positions: [], valueHoldings: 0, txs: [tx({ date: '2026-03-01', amount: -100, fee: 9 }), tx({ date: '2026-03-02', kind: 'fee', amount: -4 })] } as never, now);
    expect(c.fees).toBe(13);
  });
  it('PAC: la plusvalenza già maturata resta tassabile', () => {
    expect(simulatePac({ start: 200, startCost: 100, monthly: 0, years: 1, rate: 0, growth: 0, tax: 26, inflation: 0 })[1].net).toBeCloseTo(174, 6);
  });
});

describe('lettura dei file', () => {
  it('più separatori uguali sono sempre migliaia', () => {
    expect(parseNum('1,234,567', 'comma')).toBe(1234567);
    expect(parseNum('1.234.567', 'dot')).toBe(1234567);
    expect(parseNum('1.234,56', 'comma')).toBe(1234.56);
  });
  it('date inesistenti e orari', () => {
    expect(parseDate('31/02/2026')).toBeNull();
    expect(parseDate('29/02/2024')).toBe('2024-02-29');
    expect(parseTime('2026-01-02T09:05:07Z')).toBe('09:05:07');
    expect(parseTime('02/01/2026')).toBeNull();
  });
  it('un estratto dal più recente mantiene l’ordine reale dentro lo stesso giorno', () => {
    const r = (i: number, date: string) => ({ i, date }) as ImportRow;
    expect(chronological([r(1, '2026-01-03'), r(2, '2026-01-02'), r(3, '2026-01-02'), r(4, '2026-01-01')]).map((x) => x.i)).toEqual([4, 3, 2, 1]);
    expect(chronological([r(1, '2026-01-01'), r(2, '2026-01-02'), r(3, '2026-01-02')]).map((x) => x.i)).toEqual([1, 2, 3]);
  });
});

describe('calendario', () => {
  const ex = (id: string) => EXCHANGES.find((e) => e.id === id)!;
  it('riapertura dopo venerdì e festivi', () => {
    expect(nextTradingDay(ex('MIL'), '2026-12-30')).toBe('2027-01-04');
    expect(nextTradingDay(ex('MIL'), '2026-07-03')).toBe('2026-07-06');
  });
  it('festivi sostitutivi di Londra', () => {
    expect(ex('LSE').holidays(2026)).toContain('2026-12-28');
    expect(ex('LSE').holidays(2027)).toEqual(expect.arrayContaining(['2027-12-27', '2027-12-28']));
  });
});
