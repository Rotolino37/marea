import { describe, expect, it } from 'vitest';
import { aggregate, holdingsExposure, overlap, parseProfile } from '../src/lib/core/lookthrough';
import { simulateSell } from '../src/lib/core/sell';
import { rebalance } from '../src/lib/core/rebalance';
import { cadence, nextEvents, trailing12 } from '../src/lib/core/dividends';

const HTML = `<div data-testid="tl_etf-holdings_top-holdings_count">su 1.247</div><span data-testid="tl_etf-holdings_top-holdings_weight">26,47%</span>
<tr data-testid="etf-holdings_top-holdings_row"> <td> <a data-testid="tl_etf-holdings_top-holdings_link_name" href="https://www.justetf.com/it/stock-profiles/US0378331005" title="Apple"><span>Apple</span></a> </td> <td> <span data-testid="tl_etf-holdings_top-holdings_value_percentage">5,62%</span></td></tr>
<tr data-testid="etf-holdings_top-holdings_row"> <td> <a data-testid="tl_etf-holdings_top-holdings_link_name" href="https://www.justetf.com/it/stock-profiles/US5324571083" title="Eli Lilly &amp; Co."><span>x</span></a></td><td><span data-testid="tl_etf-holdings_top-holdings_value_percentage">1,26%</span></td></tr>
<tr data-testid="etf-holdings_countries_row"> <td data-testid="tl_etf-holdings_countries_value_name">Stati Uniti</td> <td> <span data-testid="tl_etf-holdings_countries_value_percentage">70,50%</span></td></tr>
<tr data-testid="etf-holdings_countries_row"> <td data-testid="tl_etf-holdings_countries_value_name">Altri</td> <td> <span data-testid="tl_etf-holdings_countries_value_percentage">29,50%</span></td></tr>
<tr data-testid="etf-holdings_sectors_row"> <td data-testid="tl_etf-holdings_sectors_value_name">Informatica</td> <td> <span data-testid="tl_etf-holdings_sectors_value_percentage">34,92%</span></td></tr>`;

describe('look-through', () => {
  it('parses justETF profile', () => {
    const p = parseProfile(HTML)!;
    expect(p.holdings).toEqual([{ isin: 'US0378331005', name: 'Apple', pct: 5.62 }, { isin: 'US5324571083', name: 'Eli Lilly & Co.', pct: 1.26 }]);
    expect(p.countries).toEqual([{ name: 'Stati Uniti', pct: 70.5 }, { name: 'Altri', pct: 29.5 }]);
    expect(p.sectors[0]).toEqual({ name: 'Informatica', pct: 34.92 });
    expect(p.holdingsCount).toBe(1247);
    expect(p.topWeight).toBe(26.47);
  });
  it('aggregates by weight with other bucket', () => {
    const a = aggregate([{ weight: 60, list: [{ name: 'USA', pct: 70 }, { name: 'Altri', pct: 30 }] }, { weight: 40, list: [{ name: 'USA', pct: 50 }, { name: 'Giappone', pct: 20 }] }]);
    expect(a[0]).toEqual({ name: 'USA', pct: 62 });
    expect(a.find((x) => x.name === 'Giappone')!.pct).toBeCloseTo(8);
    expect(a.find((x) => x.name === '')!.pct).toBeCloseTo(30);
  });
  it('overlap and holdings', () => {
    const a = [{ isin: 'A', name: 'a', pct: 5 }, { isin: 'B', name: 'b', pct: 3 }], b = [{ isin: 'A', name: 'a', pct: 2 }, { isin: 'C', name: 'c', pct: 4 }];
    expect(overlap(a, b)).toBe(2);
    expect(holdingsExposure([{ weight: 50, list: a }, { weight: 50, list: b }])[0]).toEqual({ isin: 'A', name: 'a', pct: 3.5, funds: 2 });
  });
});

describe('sell simulator', () => {
  const credits = [{ year: 2023, amount: 100, left: 80, expires: 2027 }, { year: 2021, amount: 50, left: 50, expires: 2025 }];
  it('ETF gains are taxed in full', () => {
    const r = simulateSell({ qty: 10, price: 120, avg: 100, fee: 5, isEtf: true, rate: 26, credits, year: 2026 });
    expect(r.pl).toBe(195); expect(r.used).toBe(0); expect(r.tax).toBeCloseTo(50.7); expect(r.net).toBeCloseTo(1200 - 5 - 50.7);
  });
  it('stock gains use unexpired credits', () => {
    const r = simulateSell({ qty: 10, price: 120, avg: 100, fee: 0, isEtf: false, rate: 26, credits, year: 2026 });
    expect(r.used).toBe(80); expect(r.taxable).toBe(120); expect(r.tax).toBeCloseTo(31.2);
  });
  it('losses create a credit', () => {
    const r = simulateSell({ qty: 10, price: 90, avg: 100, fee: 0, isEtf: true, rate: 26, credits: [], year: 2026 });
    expect(r.tax).toBe(0); expect(r.newCredit).toBe(100); expect(r.creditExpires).toBe(2030);
  });
});

describe('rebalance', () => {
  it('buys the underweight first, whole shares, fees counted', () => {
    const r = rebalance([{ key: 'a', name: 'A', price: 100, value: 6000, target: 50 }, { key: 'b', name: 'B', price: 50, value: 2000, target: 50 }], 1000, 2);
    expect(r.lines.find((l) => l.key === 'b')!.shares).toBe(19);
    expect(r.lines.find((l) => l.key === 'a')!.shares).toBe(0);
    expect(r.fees).toBe(2);
    expect(r.left).toBeCloseTo(48);
  });
  it('can sell overweight positions', () => {
    const r = rebalance([{ key: 'a', name: 'A', price: 100, value: 6000, target: 50 }, { key: 'b', name: 'B', price: 50, value: 2000, target: 50 }], 0, 2, true);
    expect(r.lines.find((l) => l.key === 'a')!.shares).toBe(-20);
    expect(r.lines.find((l) => l.key === 'b')!.shares).toBeGreaterThan(35);
  });
});

describe('dividends', () => {
  const ev = [{ date: '2025-03-20', amount: 0.3 }, { date: '2025-06-19', amount: 0.4 }, { date: '2025-09-18', amount: 0.35 }, { date: '2025-12-18', amount: 0.32 }, { date: '2026-03-19', amount: 0.31 }];
  it('detects quarterly cadence and projects', () => {
    expect(cadence(ev)).toBe(91);
    const n = nextEvents(ev, '2026-04-01', 200);
    expect(n.length).toBe(2);
    expect(n[0].amount).toBe(0.4);
    expect(trailing12(ev, '2026-04-01')).toBeCloseTo(1.38);
  });
});
