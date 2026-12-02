import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { readGrid } from '../src/lib/core/grid';
import { autoMap, detectFormat, detectHeader, headersOf, isComplete } from '../src/lib/core/detect';
import { buildRows, fingerprints, groupRows } from '../src/lib/core/build';
import { computePortfolio } from '../src/lib/core/engine';
import { parseNum, parseDate } from '../src/lib/core/parse';
import { sessionState, EXCHANGES, easter } from '../src/lib/core/markets';
import type { Tx } from '../src/lib/core/types';

async function load(path: string) {
  const b = fs.readFileSync(path);
  const { grid } = await readGrid(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), path);
  const hdr = detectHeader(grid);
  const headers = headersOf(grid, hdr);
  const map = autoMap(headers, grid, hdr);
  return { grid, hdr, headers, map, format: detectFormat(headers), built: buildRows(grid, hdr, headers, map) };
}

describe('parsing', () => {
  it('numeri in formati diversi', () => {
    expect(parseNum('1.234,56')).toBe(1234.56);
    expect(parseNum('1,234.56', 'dot')).toBe(1234.56);
    expect(parseNum("1'234.50", 'dot')).toBe(1234.5);
    expect(parseNum('12,30-')).toBe(-12.3);
    expect(parseNum('(5,00)')).toBe(-5);
    expect(parseNum('USD 210.5', 'dot')).toBe(210.5);
    expect(parseNum('-0,06')).toBe(-0.06);
  });
  it('date', () => {
    expect(parseDate('05-03-2026')).toBe('2026-03-05');
    expect(parseDate('2026-01-10T10:31:02Z')).toBe('2026-01-10');
    expect(parseDate('03/05/2026', true)).toBe('2026-03-05');
    expect(parseDate('30 Nov 2025')).toBe('2025-11-30');
  });
});

describe('formati banche', () => {
  it('DEGIRO', async () => {
    const r = await load('tests/fixtures/degiro_it.csv');
    expect(r.format?.id).toBe('degiro');
    expect(isComplete(r.map)).toBe(true);
    const rows = r.built.rows;
    expect(rows.map((x) => x.kind)).toEqual(['buy', 'sell', 'buy']);
    expect(rows[0].amount).toBe(-952.5);
    expect(rows[1].quantity).toBe(2);
    expect(rows[1].amount).toBe(200.4);
    expect(rows[2].isin).toBe('US0378331005');
    expect(rows[2].exchange).toBe('NDQ');
    expect(rows[2].currency).toBe('EUR');
    expect(rows.every((x) => x.sure)).toBe(true);
  });
  it('Scalable Capital', async () => {
    const r = await load('tests/fixtures/scalable.csv');
    expect(r.format?.id).toBe('scalable');
    const rows = r.built.rows;
    expect(rows.find((x) => x.description === 'Deposit')?.kind).toBe('deposit');
    expect(rows.filter((x) => x.kind === 'buy').length).toBe(2);
    expect(rows.find((x) => x.kind === 'sell')?.amount).toBe(62.01);
    expect(rows.find((x) => x.pending)?.date).toBe('2026-02-12');
    expect(rows.find((x) => x.kind === 'dividend')?.amount).toBe(1.23);
  });
  it('Revolut', async () => {
    const r = await load('tests/fixtures/revolut.csv');
    expect(r.format?.id).toBe('revolut');
    const k = r.built.rows.map((x) => [x.kind, x.amount]);
    expect(k).toEqual([['deposit', 500], ['buy', -421], ['sell', 215], ['dividend', 0.42]]);
    expect(r.built.rows[1].alias).toBe('AAPL');
  });
  it('Trade Republic: i tipi sconosciuti vanno confermati', async () => {
    const r = await load('tests/fixtures/traderepublic.csv');
    expect(r.format?.id).toBe('traderepublic');
    const rows = r.built.rows;
    expect(rows[0].kind).toBe('deposit');
    expect(rows[1].kind).toBe('buy');
    expect(rows[1].quantity).toBe(5);
    expect(rows[2].sure).toBe(false);
    expect(groupRows(rows)[0].sure).toBe(false);
  });
});

const REAL = process.env.MAREA_FINECO;
describe.skipIf(!REAL)('Fineco reale', () => {
  it('importa e calcola come il broker', async () => {
    const r = await load(REAL!);
    expect(r.format?.id).toBe('fineco');
    const rows = r.built.rows;
    expect(rows.length).toBe(155);
    const kinds = rows.reduce<Record<string, number>>((a, x) => ((a[x.kind] = (a[x.kind] || 0) + 1), a), {});
    expect(kinds.deposit).toBe(20);
    expect(kinds.buy + kinds.sell).toBe(84);
    expect(rows.filter((x) => !x.sure).length).toBe(0);
    const fp = await fingerprints(1, rows);
    expect(new Set(fp).size).toBe(155);
    const txs: Tx[] = rows.map((x, i) => ({ id: i + 1, account_id: 1, import_id: 1, date: x.date, value_date: x.valueDate, amount: x.amount, currency: x.currency, description: x.description, full_desc: x.fullDesc, kind: x.kind, alias: x.alias, isin: x.isin, quantity: x.quantity, price: x.price, fee: x.fee, tax: x.tax, ord: i, fingerprint: fp[i] }));
    const alias = [
      { alias: 'XTRA USA USD-1C-AC', instrument_id: 1, confirmed: 1 },
      { alias: 'XTR MSCI USD-1C-ACC', instrument_id: 2, confirmed: 1 },
      { alias: 'XTR MSCI EM MKT CL1', instrument_id: 2, confirmed: 1 },
      { alias: 'XTR STO E 600 1CC', instrument_id: 3, confirmed: 1 },
    ];
    const inst = [1, 2, 3].map((id) => ({ id, symbol: ['XD9U.MI', 'XMME.MI', 'XSX6.MI'][id - 1], name: null, isin: null, exchange: null, mic: null, currency: 'EUR', fund_currency: null, type: 'ETF', manual_price: [200.95, 77.218, 169.66][id - 1], manual_ts: null }));
    const res = computePortfolio(txs, alias, inst, { history: {}, quotes: {}, currencyOf: () => 'EUR' }, { taxRate: 26 });
    expect(res.invested).toBeCloseTo(15820.13, 2);
    expect(res.cash).toBeCloseTo(119.43, 2);
    const by = Object.fromEntries(res.positions.map((p) => [p.symbol, p]));
    expect(by['XD9U.MI'].qty).toBe(38);
    expect(by['XD9U.MI'].avg).toBeCloseTo(187.69763, 4);
    expect(by['XSX6.MI'].avg).toBeCloseTo(164.41714, 4);
    expect(Math.abs(by['XMME.MI'].avg - 73.46715)).toBeLessThan(0.01);
  });
});

describe('orari di mercato', () => {
  const mil = EXCHANGES.find((e) => e.id === 'MIL')!;
  it('Milano aperta alle 11:39 di un mercoledì feriale', () => {
    expect(sessionState(mil, new Date('2026-12-02T10:39:00Z')).state).toBe('open');
  });
  it('chiusa la sera, nel weekend e a Natale', () => {
    expect(sessionState(mil, new Date('2026-12-02T17:00:00Z')).state).toBe('post');
    expect(sessionState(mil, new Date('2026-12-05T10:00:00Z')).state).toBe('closed');
    expect(sessionState(mil, new Date('2026-12-25T10:00:00Z')).state).toBe('holiday');
  });
  it('Pasqua', () => { expect(easter(2026)).toEqual([4, 5]); expect(easter(2027)).toEqual([3, 28]); });
  it('New York con il fuso giusto', () => {
    const us = EXCHANGES.find((e) => e.id === 'US')!;
    expect(sessionState(us, new Date('2026-12-02T15:00:00Z')).state).toBe('open');
    expect(sessionState(us, new Date('2026-12-02T14:00:00Z')).state).toBe('pre');
  });
});

import { compareVersions, newerVersion } from '../src/lib/core/version';
describe('versioni', () => {
  it('beta prima della stabile, in ordine', () => {
    expect(newerVersion('2026.12.1-beta.2', '2026.12.1-beta.1')).toBe(true);
    expect(newerVersion('2026.12.1', '2026.12.1-beta.9')).toBe(true);
    expect(newerVersion('2026.12.1-beta.1', '2026.12.1')).toBe(false);
    expect(newerVersion('2027.1.1-beta.1', '2026.12.3')).toBe(true);
    expect(newerVersion('v2026.12.10', '2026.12.9')).toBe(true);
    expect(compareVersions('2026.12.1-beta.1', 'v2026.12.1-beta.1')).toBe(0);
  });
});
