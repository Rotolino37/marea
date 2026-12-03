import { describe, expect, it } from 'vitest';
import { costsByYear, periodRange, periodStats } from '../src/lib/core/period';

const tx = (date: string, kind: string, amount: number, fee: number | null = null) => ({ date, kind, amount, fee } as never);
const r = {
  txs: [tx('2025-02-01', 'deposit', 1000), tx('2025-02-03', 'buy', -995, 5), tx('2025-06-01', 'dividend', 12), tx('2026-01-10', 'deposit', 500), tx('2026-01-12', 'buy', -497, 3), tx('2026-03-31', 'fee', -2)],
  series: [{ d: '2025-02-01', value: 1000, invested: 1000 }, { d: '2025-12-31', value: 1100, invested: 1000 }, { d: '2026-03-31', value: 1700, invested: 1500 }],
  value: 1700, invested: 1500,
} as never;

describe('period', () => {
  it('ranges', () => {
    const now = new Date('2026-04-15T10:00:00Z');
    expect(periodRange('ytd', now)).toEqual({ key: 'ytd', from: '2026-01-01', to: '2026-04-15' });
    expect(periodRange('y2025', now)).toEqual({ key: 'y2025', from: '2025-01-01', to: '2025-12-31' });
    expect(periodRange('all', now).from).toBeNull();
  });
  it('stats for a year exclude flows from gain', () => {
    const s = periodStats(r, { key: 'ytd', from: '2026-01-01', to: '2026-04-15' });
    expect(s.deposits).toBe(500);
    expect(s.tradeFees).toBe(3);
    expect(s.fees).toBe(2);
    expect(s.startValue).toBe(1100);
    expect(s.flows).toBe(500);
    expect(s.gain).toBe(100);
  });
  it('costs by year', () => {
    expect(costsByYear(r)).toEqual([
      { year: 2026, tradeFees: 3, fees: 2, taxes: 0, dividends: 0, interest: 0 },
      { year: 2025, tradeFees: 5, fees: 0, taxes: 0, dividends: 12, interest: 0 },
    ]);
  });
});
