import { describe, expect, it } from 'vitest';
import { posterior, priceEvidence, traits, validIsin } from '../src/lib/core/evidence';
import { identify, type Hist, type Hit, type Net } from '../src/lib/core/identify';
import type { Bar, TradePoint } from '../src/lib/core/recognize';
import type { Tx } from '../src/lib/core/types';

const days: string[] = [];
for (let t = Date.UTC(2025, 5, 2); days.length < 200; t += 864e5) { const d = new Date(t); if (![0, 6].includes(d.getUTCDay())) days.push(d.toISOString().slice(0, 10)); }
const series = (p0: number, f: (i: number) => number): Bar[] => days.map((d, i) => { const c = p0 * f(i); return { d, o: c * 0.999, h: c * 1.004, l: c * 0.996, c, v: 5000 }; });
const wave = (i: number) => 1 + 0.12 * Math.sin(i / 9) + i * 0.0008;
const buy = (d: string, qty: number, amount: number, alias: string, isin: string | null = null): Tx => ({ id: 1, account_id: 1, import_id: 1, date: d, value_date: null, amount: -amount, currency: 'EUR', description: '', full_desc: null,
  kind: 'buy', alias, isin, quantity: qty, price: null, fee: 3, tax: null, ord: 0, fingerprint: '' });

describe('tratti della classe di quote', () => {
  it('accumulazione, distribuzione, copertura e valuta', () => {
    expect(traits('XTRA USA USD-1C-AC')).toEqual({ policy: 'acc', hedged: false, currency: 'USD' });
    expect(traits('XTR MSCI EUR 1CC').currency).toBeNull();
    expect(traits('iShares MSCI Japan UCITS ETF USD (Dist)').policy).toBe('dist');
    expect(traits('iShares S&P 500 EUR Hedged UCITS ETF (Acc)')).toEqual({ policy: 'acc', hedged: true, currency: 'EUR' });
    expect(traits('ISHS MSCI AC').policy).toBeNull();
  });
  it('cifra di controllo degli ISIN', () => {
    for (const x of ['IE00B4L5Y983', 'LU0274209237', 'IT0000072170', 'US0378331005']) expect(validIsin(x)).toBe(true);
    expect(validIsin('IE00B4L5Y984')).toBe(false);
    expect(validIsin('SWDA')).toBe(false);
  });
});

describe('peso dei prezzi', () => {
  const p = (i: number, k = 1): TradePoint => ({ date: days[i], qty: 10, amount: 1000 * wave(i) * k + 3, side: 'buy', fee: 3, price: null });
  it('una coincidenza vale di più quando il prezzo si muove', () => {
    const moving = priceEvidence([p(20), p(60)], series(100, wave), 0);
    const still = priceEvidence([{ ...p(20), amount: 1003 }, { ...p(60), amount: 1003 }], series(100, () => 1), 0);
    expect(moving.logit).toBeGreaterThan(still.logit + 2);
    expect(still.logit).toBeLessThan(0.5);
  });
  it('un prezzo fuori dal minimo e massimo è un indizio contrario', () => {
    expect(priceEvidence([p(20, 1.2), p(60, 1.2)], series(100, wave), 0).logit).toBeLessThan(-4);
  });
  it('operazioni precedenti alla quotazione e volumi impossibili', () => {
    const late = series(100, wave).slice(50);
    expect(priceEvidence([p(20)], late, 0).before).toBe(1);
    expect(priceEvidence([{ ...p(60), qty: 9000, amount: 9000 * 100 * wave(60) }], late, 0).heavy).toBe(1);
  });
  it('la probabilità cala con un rivale equivalente', () => {
    expect(posterior(12, [])).toBeGreaterThan(0.99);
    expect(posterior(12, [12])).toBeCloseTo(0.5, 2);
  });
});

describe('parametri inseriti a mano', () => {
  const real = series(74, wave);
  const H: Record<string, Bar[]> = { 'AAA.MI': real, 'BBB.MI': real, 'AAA.DE': real };
  const hits: Hit[] = [
    { symbol: 'AAA.MI', name: 'Amundi Prime Global UCITS ETF Acc', exchange: 'MIL', type: 'ETF', price: 74 },
    { symbol: 'BBB.MI', name: 'Amundi Prime Global UCITS ETF Dist', exchange: 'MIL', type: 'ETF', price: 74 },
    { symbol: 'AAA.DE', name: 'Amundi Prime Global UCITS ETF Acc', exchange: 'GER', type: 'ETF', price: 74 },
  ];
  const net: Net = {
    lookup: async () => ({ hits, total: hits.length }),
    search: async (q) => (q === 'IE00B4L5Y983' ? [hits[1]] : hits),
    history: async (s, a, b): Promise<Hist> => { if (!H[s]) throw new Error('no'); return { bars: H[s].filter((x) => x.d >= a && x.d <= b), splits: [], currency: 'EUR', name: null }; },
    closes: async () => ({}),
  };
  const trades = [20, 50, 90].map((i) => buy(days[i], 10, 740 * wave(i) + 3, 'AMUNDI PRIME GLOBAL ACC'));
  const ctx = { prefer: ['.MI'], acct: 'EUR', today: '2026-03-01' };
  it('la politica dei proventi distingue due classi con lo stesso prezzo', async () => {
    const s = await identify(net, 'AMUNDI PRIME GLOBAL ACC', trades, ctx);
    expect(s?.symbol).toBe('AAA.MI');
    expect(s?.signals.find((x) => x.key === 'policy')?.state).toBe('ok');
  });
  it('la borsa indicata a mano vince su quella preferita', async () => {
    const s = await identify(net, 'AMUNDI PRIME GLOBAL ACC', trades, { ...ctx, hints: { suffix: '.DE' } });
    expect(s?.symbol).toBe('AAA.DE');
  });
  it('l’ISIN indicato a mano limita la ricerca a quel titolo', async () => {
    const s = await identify(net, 'NOME SCONOSCIUTO', trades, { ...ctx, hints: { isin: 'IE00B4L5Y983' } });
    expect(s?.symbol).toBe('BBB.MI');
    expect(s?.confident).toBe(true);
  });
  it('un ticker indicato a mano viene verificato da solo', async () => {
    const s = await identify(net, 'QUALCOSA', trades, { ...ctx, hints: { symbol: 'AAA.MI' } });
    expect([s?.symbol, s?.matched]).toEqual(['AAA.MI', 3]);
  });
});
