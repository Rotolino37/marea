import { describe, expect, it } from 'vitest';
import { identify, type Hist, type Hit, type Net } from '../src/lib/core/identify';
import { checkTrades, expandAlias, nameScore, pickBest, type Bar, type TradePoint } from '../src/lib/core/recognize';
import type { Tx } from '../src/lib/core/types';

function series(start: string, n: number, p0: number, drift: number): Bar[] {
  const out: Bar[] = [];
  let d = new Date(start + 'T00:00:00Z'), p = p0, seed = 11;
  while (out.length < n) {
    if (d.getUTCDay() % 6) {
      seed = (seed * 16807) % 2147483647;
      const r1 = seed / 2147483647;
      seed = (seed * 16807) % 2147483647;
      const o = p * (1 + drift * (seed / 2147483647 - 0.5)), c = o * (1 + drift * (r1 - 0.5) * 3);
      out.push({ d: d.toISOString().slice(0, 10), o, c, h: Math.max(o, c) * 1.002, l: Math.min(o, c) * 0.998 });
      p = c;
    }
    d = new Date(d.getTime() + 864e5);
  }
  return out;
}

const tx = (date: string, qty: number, amount: number, kind: 'buy' | 'sell' = 'buy', alias = 'X'): Tx => ({
  id: 0, account_id: 1, import_id: 1, date, value_date: null, amount: kind === 'buy' ? -amount : amount, currency: 'EUR', description: '', full_desc: null,
  kind, alias, isin: null, quantity: qty, price: null, fee: null, tax: null, ord: 0, fingerprint: '',
});

describe('nomi abbreviati delle banche', () => {
  it('espande emittente e indice', () => {
    expect(expandAlias('XTR STO E 600 1CC').queries[0]).toBe('Xtrackers Stoxx Europe 600');
    expect(expandAlias('ISHS MSCI NH AM USD').queries[0]).toBe('iShares MSCI North America');
    expect(expandAlias('XTRA USA USD-1C-AC').queries[0]).toBe('Xtrackers MSCI USA');
    expect(expandAlias('ISHS CR WD USD-AC').queries[0]).toBe('iShares Core MSCI World');
    expect(expandAlias('ETF MSCI GIAPPONE').queries[0]).toBe('MSCI Japan');
    expect(expandAlias('XTR MSCI EUR 1CC').queries[0]).toBe('Xtrackers MSCI Europe');
    expect(expandAlias('ISH MSCI EX-JAP USD').queries).toContain('iShares MSCI Pacific ex Japan');
  });
  it('premia il nome più specifico', () => {
    const e = expandAlias('XTRA USA USD-1C-AC');
    expect(nameScore(e, 'XTRACKERS MSCI USA UCITS ETF')).toBeGreaterThan(nameScore(e, 'XTRACKERS USA NETZERO PARIS UCI'));
    expect(nameScore(e, 'iShares Core MSCI World')).toBeLessThan(0.5);
  });
});

describe('confronto con lo storico', () => {
  const bars = series('2026-01-05', 120, 100, 0.03);
  const at = (i: number) => bars[i];
  it('riconosce gli addebiti a valuta T+2 e le commissioni fisse', () => {
    const pts: TradePoint[] = [10, 30, 55, 80].map((i) => ({ date: at(i + 2).d, qty: 10, amount: at(i).c * 10 + 2.95, side: 'buy', fee: null, price: null }));
    const c = checkTrades(pts, bars);
    expect(c.matched).toBe(4);
    expect(c.shift).toBe(2);
    expect(c.feeFit).toBe(1);
  });
  it('scarta un fondo con prezzi diversi', () => {
    const other = bars.map((b) => ({ ...b, o: b.o * 1.06, h: b.h * 1.06, l: b.l * 1.06, c: b.c * 1.06 }));
    const pts: TradePoint[] = [10, 40, 70].map((i) => ({ date: at(i).d, qty: 10, amount: at(i).c * 10 + 5, side: 'buy', fee: null, price: null }));
    const good = checkTrades(pts, bars), bad = checkTrades(pts, other);
    const r = pickBest([
      { symbol: 'A.MI', name: 'A', check: bad, preferred: true, nameScore: 0.9 },
      { symbol: 'B.MI', name: 'B', check: good, preferred: true, nameScore: 0.6 },
    ]);
    expect(r.best?.symbol).toBe('B.MI');
  });
  it('converte il cambio per i titoli quotati in dollari', () => {
    const pts: TradePoint[] = [12, 50, 90].map((i) => ({ date: at(i).d, qty: 2, amount: (at(i).c * 2) / 1.1 + 3, side: 'buy', fee: null, price: null }));
    expect(checkTrades(pts, bars).matched).toBeLessThan(3);
    expect(checkTrades(pts, bars, { fx: () => 1 / 1.1 }).matched).toBe(3);
  });
});

describe('identificazione completa', () => {
  const real = series('2025-06-02', 260, 74, 0.03);
  const fake = real.map((b) => ({ ...b, o: b.o * 0.92, h: b.h * 0.92, l: b.l * 0.92, c: b.c * 0.92 }));
  const H: Record<string, Bar[]> = { 'XMME.MI': real, 'XMME.DE': real, 'XMEM.MI': fake, 'XMME.L': real.map((b) => ({ ...b, c: b.c * 1.1, o: b.o * 1.1, h: b.h * 1.1, l: b.l * 1.1 })) };
  const hits: Hit[] = [
    { symbol: 'XMEM.MI', name: 'XTRACKERS MSCI EMERG MKTS SWAP', exchange: 'MIL', type: 'ETF', price: 70 },
    { symbol: 'XMME.DE', name: 'Xtr.(IE)-MSCI Emerging MarketsR', exchange: 'GER', type: 'ETF', price: 77 },
    { symbol: 'XMME.L', name: 'XTRACKERS MSCI EMERGING MARKETS', exchange: 'LSE', type: 'ETF', price: 84 },
  ];
  const net: Net = {
    lookup: async () => ({ hits, total: hits.length }),
    search: async () => [],
    history: async (s, from, to): Promise<Hist> => {
      if (!H[s]) throw new Error('no data');
      return { bars: H[s].filter((b) => b.d >= from && b.d <= to), splits: [], currency: s.endsWith('.L') ? 'USD' : 'EUR', name: s };
    },
    closes: async () => ({}),
  };
  it('trova la quotazione di Milano anche se la ricerca restituisce solo altre borse', async () => {
    const trades = [40, 90, 150, 200].map((i) => tx(real[i + 2].d, 12, real[i].c * 12 + 2.95, 'buy', 'XTR MSCI EM MKT CL1'));
    const s = await identify(net, 'XTR MSCI EM MKT CL1', trades, { prefer: ['.MI'], acct: 'EUR', today: '2026-06-01' });
    expect(s?.symbol).toBe('XMME.MI');
    expect(s?.confident).toBe(true);
  });
});
