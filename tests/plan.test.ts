import { describe, expect, it } from 'vitest';
import { requiredMonthly, simulateFire, simulatePac, xirr, type FireInput } from '../src/lib/core/plan';
import { simulateModel } from '../src/lib/core/benchmark';
import { checkTrades, knownAlias, pickBest, searchName } from '../src/lib/core/recognize';
import { computePortfolio, type SeriesPoint } from '../src/lib/core/engine';
import type { Tx } from '../src/lib/core/types';

const base: FireInput = { age: 35, start: 20000, monthly: 800, monthlyGrowth: 0, spend: 2000, targetAge: 55, income: [], oneOff: [],
  returns: [5, 7, 9], inflation: 2, tax: 26, withdrawal: 4, horizon: 95 };

describe('simulatori', () => {
  it('PAC senza rendimento = somma dei versamenti', () => {
    const r = simulatePac({ start: 1000, monthly: 100, years: 10, rate: 0, growth: 0, tax: 26, inflation: 0 });
    expect(r[10].capital).toBeCloseTo(13000, 6);
    expect(r[10].gain).toBeCloseTo(0, 6);
  });
  it('PAC al 7%: valore futuro di una rendita mensile', () => {
    const r = simulatePac({ start: 0, monthly: 100, years: 10, rate: 7, growth: 0, tax: 0, inflation: 0 });
    const m = Math.pow(1.07, 1 / 12) - 1;
    expect(r[10].capital).toBeCloseTo((100 * (Math.pow(1 + m, 120) - 1)) / m, 4);
  });
  it('versamento per l’obiettivo e simulazione coincidono', () => {
    const need = requiredMonthly(100000, 10000, 10, 6);
    const r = simulatePac({ start: 10000, monthly: need, years: 10, rate: 6, growth: 0, tax: 0, inflation: 0 });
    expect(r[10].capital).toBeCloseTo(100000, 2);
  });
  it('FIRE: rendimenti più alti anticipano la data; la pensione riduce il capitale necessario', () => {
    const [p, m, o] = base.returns.map((x) => simulateFire(base, x));
    expect(m.fireAge).not.toBeNull();
    expect(o.fireAge!).toBeLessThanOrEqual(m.fireAge!);
    expect(m.fireAge!).toBeLessThanOrEqual(p.fireAge ?? 999);
    const withPension = simulateFire({ ...base, income: [{ from: 35, monthly: 1000 }] }, 7);
    expect(withPension.rows[0].needed).toBeLessThan(m.rows[0].needed);
    // 2000 €/mese al 4% senza tasse né inflazione nel primo anno: 600.000
    const plain = simulateFire({ ...base, tax: 0 }, 7);
    expect(plain.rows[0].needed).toBeCloseTo(600000, 0);
  });
  it('XIRR: 100 → 110 in un anno = 10%', () => {
    expect(xirr([{ d: '2024-01-01', v: -100 }, { d: '2025-01-01', v: 110 }])!).toBeCloseTo(10, 0);
  });
});

describe('portafogli modello', () => {
  const pts = (rows: [string, number][]): SeriesPoint[] => rows.map(([d, traded]) => ({ d, t: Date.parse(d), value: 0, invested: 0, gain: 0, holdings: 0, traded }));
  it('replica gli acquisti sul prezzo del giorno', () => {
    const series = pts([['2024-01-02', 1000], ['2024-01-03', 1000], ['2024-01-04', 2000]]);
    const hist = { A: [['2024-01-02', 10], ['2024-01-03', 20], ['2024-01-04', 20]] as [string, number][] };
    const v = simulateModel(series, [{ symbol: 'A', w: 1 }], hist)!;
    expect(v).toEqual([1000, 2000, 3000]);
  });
  it('vendite riducono le quote in proporzione', () => {
    const series = pts([['2024-01-02', 1000], ['2024-01-03', 500]]);
    const hist = { A: [['2024-01-02', 10], ['2024-01-03', 10]] as [string, number][], B: [['2024-01-02', 5], ['2024-01-03', 5]] as [string, number][] };
    const v = simulateModel(series, [{ symbol: 'A', w: 0.6 }, { symbol: 'B', w: 0.4 }], hist)!;
    expect(v[1]).toBeCloseTo(500, 6);
  });
  it('senza storico restituisce null', () => {
    expect(simulateModel(pts([['2024-01-02', 1]]), [{ symbol: 'X', w: 1 }], {})).toBeNull();
  });
});

describe('riconoscimento dei titoli', () => {
  it('dizionario e nome ripulito', () => {
    expect(knownAlias('XTR STO E 600 1CC')?.symbol).toBe('XSX6.MI');
    expect(searchName('XTR STO E 600 1CC')).toBe('XTR STO E 600');
  });
  it('sceglie la borsa con prezzi coerenti e preferisce quella abituale a parità', () => {
    const trades = [{ date: '2024-01-02', unit: 100.2 }, { date: '2024-02-01', unit: 105.1 }, { date: '2024-03-01', unit: 99.9 }];
    const eur: [string, number][] = [['2024-01-02', 100], ['2024-02-01', 105], ['2024-03-01', 100]];
    const usd: [string, number][] = [['2024-01-02', 109], ['2024-02-01', 114], ['2024-03-01', 108]];
    const mk = (symbol: string, s: [string, number][], preferred: boolean) => ({ symbol, name: symbol, check: checkTrades(trades, s), preferred });
    const { best, confident } = pickBest([mk('X.DE', eur, false), mk('X.MI', eur, true), mk('X.L', usd, false)]);
    expect(best?.symbol).toBe('X.MI');
    expect(confident).toBe(true);
    expect(pickBest([mk('X.L', usd, false)]).best).toBeNull();
  });
});

describe('frazionamenti', () => {
  it('la quantità si moltiplica alla data dello split', () => {
    const tx: Tx = { id: 1, account_id: 1, import_id: 1, date: '2024-01-02', value_date: null, amount: -1000, currency: 'EUR', description: 'Acquisto', full_desc: null,
      kind: 'buy', alias: 'ACME', isin: null, quantity: 10, price: 100, fee: null, tax: null, ord: 0, fingerprint: 'a' };
    const inst = [{ id: 1, symbol: 'ACME.MI', name: 'Acme', isin: null, exchange: null, mic: null, currency: 'EUR', fund_currency: null, type: 'Azione', manual_price: null, manual_ts: null }];
    const hist: [string, number][] = [['2024-01-02', 100], ['2024-01-03', 100], ['2024-06-03', 25], ['2024-06-04', 26]];
    const r = computePortfolio([tx], [{ alias: 'ACME', instrument_id: 1, confirmed: 1 }], inst,
      { history: { 'ACME.MI': hist }, quotes: {}, currencyOf: () => 'EUR', splits: { 'ACME.MI': { '2024-06-03': 4 } } }, { taxRate: 26, until: '2024-06-04' });
    expect(r.positions[0].qty).toBe(40);
    expect(r.positions[0].value).toBeCloseTo(1040, 6);
    expect(r.positions[0].avg).toBeCloseTo(25, 6);
  });
});

import { yearlyReturns } from '../src/lib/core/returns';
describe('rendimenti', () => {
  it('versamenti non sono rendimento; +10% di mercato = +10% time-weighted', () => {
    const P = (d: string, value: number, invested: number) => ({ d, t: Date.parse(d), value, invested, gain: value - invested, holdings: value, traded: invested });
    const s = [P('2024-01-02', 1000, 1000), P('2024-06-03', 1100, 1000), P('2024-06-04', 2100, 2000), P('2024-12-31', 2100, 2000)];
    const r = yearlyReturns(s, 0);
    expect(r.years[0].twr).toBeCloseTo(10, 6);
    expect(r.years[0].mwr!).toBeGreaterThan(0);
  });
});

import { taxBag } from '../src/lib/core/taxbag';
describe('zainetto fiscale', () => {
  const tx = (id: number, date: string, kind: 'buy' | 'sell', q: number, amount: number) => ({ id, account_id: 1, import_id: 1, date, value_date: null, amount, currency: 'EUR', description: '', full_desc: null, kind, alias: 'X', isin: null, quantity: q, price: null, fee: null, tax: null, ord: id, fingerprint: String(id) });
  const pos = (name: string, type: string, trades: ReturnType<typeof tx>[]) => ({ key: name, inst: { type } as never, aliases: [], name, symbol: name, trades } as never);
  it('perdita su ETF crea credito; guadagno su ETF non lo usa; guadagno su azione sì', () => {
    const r = { positions: [], closed: [
      pos('ETF1', 'ETF', [tx(1, '2024-01-10', 'buy', 10, -1000), tx(2, '2024-06-10', 'sell', 10, 800)]),
      pos('ETF2', 'ETF', [tx(3, '2024-01-10', 'buy', 10, -1000), tx(4, '2025-03-10', 'sell', 10, 1300)]),
      pos('AZ', 'Azione', [tx(5, '2024-01-10', 'buy', 10, -1000), tx(6, '2025-06-10', 'sell', 10, 1150)]),
    ] } as never;
    const b = taxBag(r, {}, new Date('2026-01-01'));
    expect(b.etfGains).toBeCloseTo(300, 6);
    expect(b.available).toBeCloseTo(50, 6);
    expect(b.credits[0].expires).toBe(2028);
    expect(b.taxableStockGains).toBeCloseTo(0, 6);
  });
});
