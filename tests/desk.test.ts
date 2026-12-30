import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/lib/market/resolve', () => ({
  borsaFacts: async () => ({ code: 'SWDA', fund: 'USD', ter: 0.2, name: 'x' }),
  exchangeById: (id: string) => ({ id, suffix: id === 'MIL' ? '.MI' : '.DE' }),
  factsOfSymbol: async () => null,
  suffixFor: (ex: { suffix: string }) => ex.suffix,
  exchangeIdOf: (s: string) => (s.endsWith('.MI') ? 'MIL' : 'XETRA'),
  fxFor: async () => null,
  probe: async (symbol: string) => ({ symbol, name: 'iShares Core MSCI World', currency: 'EUR', price: 101,
    hist: { bars: [{ d: '2026-03-02', o: 99, h: 100.5, l: 98.8, c: 100 }, { d: '2026-03-04', o: 100, h: 101, l: 99.5, c: 100.8 }], splits: [], currency: 'EUR', name: 'x' } }),
  symbolFor: async (isin: string | null, cur: string, ex: { suffix: string }) => (isin && ex.suffix === '.MI' ? 'SWDA.MI' : cur ? cur.split('.')[0] + ex.suffix : null),
  withSuffix: (t: string, ex: { suffix: string } | null) => (t.includes('.') || !ex ? t.toUpperCase() : t.toUpperCase() + ex.suffix),
}));
const calls: { hints: Record<string, unknown> }[] = [];
vi.mock('../src/lib/market/recognize', () => ({
  recognize: async (alias: string, _tx: unknown, ctx: { hints: Record<string, unknown> }) => {
    calls.push({ hints: ctx.hints });
    const h = ctx.hints;
    if (!h.isin && !h.symbol && !h.name) return null;
    return { alias, symbol: 'SWDA.MI', name: 'iShares Core MSCI World', isin: 'IE00B4L5Y983', fund: 'USD', type: 'ETF', matched: 2, total: 2, avgDev: 0, confident: true, source: 'search', currency: 'EUR', shift: 0,
      alternatives: [], ter: 0.2, confidence: 0.99, signals: [{ key: 'isin', state: 'ok', weight: 10 }] };
  },
}));
import { TitleDesk } from '../src/lib/views/import/desk.svelte';
import type { ImportRow } from '../src/lib/core/types';

const row = (o: Partial<ImportRow>): ImportRow => ({ i: 0, date: '2026-03-02', valueDate: null, description: '', fullDesc: null, amount: -1009, currency: 'EUR', kind: 'buy', sure: true, group: 'g', alias: 'ishs core msci world', isin: null, ticker: null, exchange: null, quantity: 10, price: null, fee: null, tax: null, pending: false, ...o } as ImportRow);

describe('TitleDesk', () => {
  const rows = [row({}), row({ date: '2026-03-04', amount: -1013, quantity: 10 }), row({ alias: 'fineco', kind: 'deposit', quantity: null })];
  it('groups trade rows by alias and skips linked', () => {
    const d = new TitleDesk();
    d.setup(rows, [0, 1, 2], new Set());
    expect(d.rows.map((r) => [r.alias, r.idx])).toEqual([['ishs core msci world', [0, 1]]]);
    d.setup(rows, [0, 1, 2], new Set(['ishs core msci world']));
    expect(d.rows).toEqual([]);
  });
  it('derives price from fee and fee from price', () => {
    const d = new TitleDesk();
    d.setup(rows, [0, 1], new Set());
    expect(d.effective(0)).toEqual({ fee: null, price: null });
    d.fee = '9';
    expect(d.effective(0)).toEqual({ fee: 9, price: 100 });
    d.edits = { 0: { price: 100.2 } };
    expect(d.effective(0)).toEqual({ fee: 7, price: 100.2 });
  });
  it('flags trades outside the daily range but keeps them', async () => {
    const d = new TitleDesk();
    d.setup(rows, [0, 1], new Set());
    await d.setTicker(d.rows[0], 'swda');
    expect(d.rows[0].symbol).toBe('SWDA.DE');
    d.shift = 0;
    d.rows[0].shift = 0;
    d.fee = '9';
    expect(d.status(d.rows[0])).toBe('ok');
    d.edits = { 1: { price: 104 } };
    expect(d.details(d.rows[0]).map((x) => x.status)).toEqual(['ok', 'bad']);
    expect(d.status(d.rows[0])).toBe('warn');
    expect(d.effective(1).price).toBe(104);
  });
  it('reads TER on Milan and warns on mismatch', async () => {
    const d = new TitleDesk();
    d.setup(rows, [0, 1], new Set());
    const r = d.rows[0];
    r.isin = 'IE00B4L5Y983';
    await d.setExchange(r, 'MIL');
    expect(r.symbol).toBe('SWDA.MI');
    expect(r.ter).toBe('0.2');
    r.ter = '0.25';
    expect(d.terWarn(r)).toBe(true);
    r.ref.isin = 'IE00B4L5Y983'; r.isin = 'IE00B4L5Y984';
    expect(d.isinWarn(r)).toBe(true);
  });
  it('ogni parametro inserito a mano rilancia subito la ricerca e resta bloccato', async () => {
    const d = new TitleDesk();
    d.setup(rows, [0, 1], new Set());
    await d.recognize(() => [], { prefer: ['.MI'], acct: 'EUR' });
    const r = d.rows[0];
    expect([r.symbol, r.note]).toEqual(['', 'notfound']);
    calls.length = 0;
    await d.setName(r, 'iShares Core MSCI World');
    expect(calls[0].hints).toMatchObject({ name: 'iShares Core MSCI World', isin: null });
    expect([r.symbol, r.isin, r.ter, r.note]).toEqual(['SWDA.MI', 'IE00B4L5Y983', '0.2', null]);
    await d.setTer(r, '0.3');
    expect([r.ter, r.locks.ter]).toEqual(['0.3', true]);
    await d.setIsin(r, 'IE00B4L5Y984');
    expect(r.note).toBe('badisin');
    await d.unlock(r);
    expect(r.locks).toEqual({});
  });
});
