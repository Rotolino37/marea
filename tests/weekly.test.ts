import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { computeWeek, renderWeek, type Snapshot } from '../server/weekly';

const snap: Snapshot = { at: '2026-12-01T10:00:00Z', value: 21000, invested: 20000, cash: 1000, gain: 1000, gainPct: 5, mwr: 3.4, positions: [
  { symbol: 'SWDA.MI', name: 'iShares Core MSCI World', qty: 100, avg: 95, price: 100, value: 10000, currency: 'EUR' },
  { symbol: 'IUSQ.DE', name: 'iShares MSCI ACWI', qty: 50, avg: 80, price: 84, value: 4200, currency: 'EUR' },
  { symbol: 'VUSA.L', name: 'Vanguard S&P 500 <Dist>', qty: 60, avg: 90, price: 95, value: 5800, currency: 'GBP' },
  { symbol: null, name: 'Titolo non collegato', qty: 10, avg: 10, price: 10, value: 100, currency: null },
] };
const charts: Record<string, [string, number][]> = {
  'SWDA.MI': [['2026-11-26', 98], ['2026-12-03', 101]],
  'IUSQ.DE': [['2026-11-26', 85], ['2026-12-03', 84]],
  'VUSA.L': [['2026-11-26', 80], ['2026-12-03', 82]],
  'EURGBP=X': [['2026-11-26', 0.85], ['2026-12-03', 0.84]],
};
const fetch = async (s: string) => (charts[s] ? { closes: charts[s], currency: s === 'VUSA.L' ? 'GBP' : s.endsWith('=X') ? 'GBP' : 'EUR' } : null);

describe('weekly report', () => {
  it('computes the week with fx and missing prices', async () => {
    const w = await computeWeek(snap, fetch, new Date('2026-12-03T09:00:00Z'));
    const sw = w.lines.find((l) => l.symbol === 'SWDA.MI')!;
    expect(sw.value).toBe(10100);
    expect(sw.week).toBe(300);
    const vu = w.lines.find((l) => l.symbol === 'VUSA.L')!;
    expect(vu.value).toBeCloseTo((60 * 82) / 0.84, 4);
    expect(w.live).toBe(false);
    expect(w.value).toBeCloseTo(w.lines.reduce((s, l) => s + l.value, 0) + 1000, 6);
  });
  it('renders escaped, localized html', async () => {
    const w = await computeWeek(snap, fetch, new Date('2026-12-03T09:00:00Z'));
    const m = renderWeek(w, 'it', 'https://marea.example');
    expect(m.html).toContain('&lt;Dist&gt;');
    expect(m.html).not.toContain('<Dist>');
    expect(m.subject).toMatch(/^Marea · settimana /);
    expect(m.text).toContain('Valore del portafoglio');
    expect(renderWeek(w, 'de').html).toContain('Portfoliowert');
    writeFileSync('/tmp/ms/weekly.html', m.html);
  });
});
