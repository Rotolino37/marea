import { describe, expect, it } from 'vitest';
import { identify, type Hist, type Hit, type Net } from '../src/lib/core/identify';
import { businessDaysBack, checkTrades, decide, expandAlias, knownAlias, nameFit, nameScore, type Bar, type Check, type TradePoint } from '../src/lib/core/recognize';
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
  it('trova nel dizionario i nomi Fineco come compaiono nell’estratto conto', () => {
    const map: Record<string, string> = {
      'XTRA USA USD-1C-AC': 'XD9U.MI', 'XTR STO E 600 1CC': 'XSX6.MI', 'XTR MSCI EM MKT CL1': 'XMME.MI', 'XTR MSCI USD-1C-ACC': 'XMME.MI',
      'XTR MSCI EUR 1CC': 'XMEU.MI', 'ISHS MSCI NH AM USD': 'INAA.MI', 'ISH MSCI EX-JAP USD': 'SPXJ.MI', 'ETF MSCI GIAPPONE': 'IJPN.MI',
      'ISHS CR WD USD-AC': 'SWDA.MI', 'L&G ARTIFI USD-ACC': 'AIAI.MI', 'ISHS AUT ETF USD-AC': 'RBOT.MI', 'VAN CORP BD EUR-ACC': 'VECA.MI',
      'XTR2 EGB 1CC': 'XGLE.MI', 'ISHS MSCI EM USD-AC': 'SEMA.MI', 'ISH MSCI GLB USD-AC': 'SEME.MI', 'ISHS MSCI AC USD-AC': 'ISAC.MI',
      'ISH DVCMSP T': 'EXXY.MI', 'FINECOBANK': 'FBK.MI',
    };
    for (const [a, sym] of Object.entries(map)) {
      expect(knownAlias(a)?.symbol).toBe(sym);
      const k = knownAlias(a)!;
      expect(nameFit(expandAlias(a), k.name)).toMatchObject({ issuerOk: true, coverage: 1 });
    }
  });
  it('espande emittente e indice', () => {
    expect(expandAlias('XTR STO E 600 1CC').queries[0]).toBe('Xtrackers Stoxx Europe 600');
    expect(expandAlias('ISHS MSCI NH AM USD').queries[0]).toBe('iShares MSCI North America');
    expect(expandAlias('XTRA USA USD-1C-AC').queries[0]).toBe('Xtrackers MSCI USA');
    expect(expandAlias('ISHS CR WD USD-AC').queries[0]).toBe('iShares Core MSCI World');
    expect(expandAlias('ETF MSCI GIAPPONE').queries[0]).toBe('MSCI Japan');
    expect(expandAlias('XTR MSCI EUR 1CC').queries[0]).toBe('Xtrackers MSCI Europe');
    expect(expandAlias('ISH MSCI EX-JAP USD').queries).toContain('iShares MSCI Pacific ex Japan');
    expect(expandAlias('ISHS MSCI EM USD-AC').queries[0]).toBe('iShares MSCI Emerging Markets');
  });
  it('scarta nomi incoerenti anche se i prezzi tornano', () => {
    const ai = expandAlias('L&G ARTIFI USD-ACC');
    expect(nameFit(ai, 'Virtus Artificial Intelligence & Technology Opportunities Fund').issuerOk).toBe(false);
    expect(nameFit(ai, 'L&G Artificial Intelligence UCITS ETF')).toMatchObject({ issuerOk: true, coverage: 1 });
    const egb = expandAlias('XTR2 EGB 1CC');
    expect(nameFit(egb, 'Xtrackers S&P 500 2x Leveraged Daily Swap UCITS ETF 1C').coverage).toBe(0);
    expect(nameFit(egb, 'Xtrackers II Eurozone Government Bond UCITS ETF 1C EUR').coverage).toBe(1);
    expect(nameFit(expandAlias('ISH DVCMSP T'), 'iShares Diversified Commodity Swap UCITS ETF').coverage).toBe(1);
    expect(nameFit(expandAlias('ISHS MSCI EM USD-AC'), 'iShares MSCI EM UCITS ETF USD (Acc)').coverage).toBe(1);
    expect(nameFit(expandAlias('ISH MSCI GLB USD-AC'), 'iShares MSCI World UCITS ETF').coverage).toBeLessThan(1);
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
  it('conta i giorni lavorativi saltando weekend e festività', () => {
    expect(businessDaysBack('2025-08-04', 2)).toBe('2025-07-31');
    expect(businessDaysBack('2026-04-07', 2)).toBe('2026-04-01');
  });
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
    const fit = { coverage: 1, issuerOk: true, score: 1 };
    const r = decide([
      { symbol: 'A.MI', name: 'Alpha Fund', check: bad, tier: 0, fit },
      { symbol: 'B.MI', name: 'Beta Fund', check: good, tier: 0, fit },
    ]);
    expect(r.best?.symbol).toBe('B.MI');
  });
  it('preferisce la borsa abituale per lo stesso fondo e non lo considera un rivale', () => {
    const c: Check = { matched: 4, total: 4, missing: 0, avgDev: 0, shift: 2, feeFit: 1 };
    const fit = { coverage: 1, issuerOk: true, score: 1 };
    const r = decide([
      { symbol: 'EUNJ.DE', name: 'iShares MSCI Pacific ex-Japan UCITS ETF USD (Dist)', check: { ...c, feeFit: 1 }, tier: 1, fit },
      { symbol: 'SPXJ.MI', name: 'iShares MSCI Pacific ex-Japan UCITS ETF USD (Dist)', check: { ...c, feeFit: 0.33 }, tier: 0, fit },
    ]);
    expect(r.best?.symbol).toBe('SPXJ.MI');
    expect(r.confident).toBe(true);
  });
  it('non propone un titolo con nome incoerente', () => {
    const c: Check = { matched: 3, total: 3, missing: 0, avgDev: 0, shift: 0, feeFit: 1 };
    const r = decide([{ symbol: 'AIO', name: 'Virtus Artificial Intelligence', check: c, tier: 2, fit: { coverage: 1, issuerOk: false, score: 0.2 } }]);
    expect(r.best).toBeNull();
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

describe('esca con prezzi identici', () => {
  const bars = series('2025-06-02', 120, 21, 0.03);
  const mk = (s: string, name: string, currency = 'EUR'): [string, Hist] => [s, { bars, splits: [], currency, name }];
  const H = Object.fromEntries([
    mk('AIO', 'Virtus Artificial Intelligence & Technology Opportunities Fund'),
    mk('DBPG.DE', 'Xtrackers S&P 500 2x Leveraged Daily Swap UCITS ETF 1C'),
    mk('AIAI.MI', 'L&G Artificial Intelligence UCITS ETF'),
  ]);
  const hits: Hit[] = [
    { symbol: 'AIO', name: 'Virtus Artificial Intelligence & Technology Opportunities Fund', exchange: 'NYQ', type: 'EQUITY', price: 21 },
    { symbol: 'DBPG.DE', name: 'Xtrackers S&P 500 2x Leveraged', exchange: 'GER', type: 'ETF', price: 21 },
    { symbol: 'AIAI.L', name: 'L&G Artificial Intelligence UCITS ETF', exchange: 'LSE', type: 'ETF', price: 24 },
  ];
  const net: Net = {
    lookup: async () => ({ hits, total: hits.length }), search: async () => hits,
    history: async (s, from, to) => { if (!H[s]) throw new Error('no data'); return { ...H[s], bars: H[s].bars.filter((b) => b.d >= from && b.d <= to) }; },
    closes: async () => ({}),
  };
  const trades = (alias: string) => [20, 50, 80].map((i) => tx(bars[i + 2].d, 8, bars[i].c * 8 + 2.95, 'buy', alias));
  it('sceglie il fondo con emittente e nome coerenti', async () => {
    const s = await identify(net, 'L&G ARTIFI USD', trades('L&G ARTIFI USD'), { prefer: ['.MI'], acct: 'EUR', today: '2025-12-01' });
    expect(s?.symbol).toBe('AIAI.MI');
  });
  it('non propone nulla se nessun nome è coerente', async () => {
    const s = await identify(net, 'XTR2 EGB 2C', trades('XTR2 EGB 2C'), { prefer: ['.MI'], acct: 'EUR', today: '2025-12-01' });
    expect(s).toBeNull();
  });
});

describe('fonti esterne', () => {
  it('legge ISIN, mercato e nome dalla ricerca di Borsa Italiana', async () => {
    const { parseListed } = await import('../src/lib/market/recognize');
    const html = '<a href="https://www.borsaitaliana.it/borsa/search/scheda.html?code=IE00B02KXH56&amp;mic=XAMS&amp;lang=it" title="Ishares Msci Japan Ucits Etf (dist)">x</a>'
      + '<a href="https://www.borsaitaliana.it/borsa/search/scheda.html?code=IE00B02KXH56&amp;mic=ETFP&amp;lang=it" title="Ishares Msci Japan Ucits Etf Usd Dist">x</a>';
    expect(parseListed(html)).toEqual([
      { isin: 'IE00B02KXH56', mic: 'XAMS', name: 'Ishares Msci Japan Ucits Etf (dist)' },
      { isin: 'IE00B02KXH56', mic: 'ETFP', name: 'Ishares Msci Japan Ucits Etf Usd Dist' },
    ]);
  });
  it('legge i ticker di ogni borsa da justETF', async () => {
    const { parseListings } = await import('../src/lib/market/recognize');
    const row = (mic: string, cur: string, t: string) => `<tr data-testid="etf-trade-data-panel_row-${mic}"><td data-testid="etf-trade-data-panel_row-${mic}_listing">x</td><td data-testid="etf-trade-data-panel_row-${mic}_trade-currency">${cur}</td><td data-testid="etf-trade-data-panel_row-${mic}_ticker">${t}</td></tr>`;
    expect(parseListings(row('xmil', 'EUR', 'ISAC') + row('xetr', 'EUR', 'IUSQ'))).toEqual([
      { mic: 'xmil', ticker: 'ISAC', currency: 'EUR' }, { mic: 'xetr', ticker: 'IUSQ', currency: 'EUR' },
    ]);
  });
});

describe('prezzo calcolato dall’importazione', () => {
  it('non scambia importo diviso quantità per il prezzo eseguito', async () => {
    const bars = series('2025-06-02', 80, 12.4, 0.02);
    const net: Net = { lookup: async () => ({ hits: [], total: 0 }), search: async () => [], closes: async () => ({}),
      history: async (_s, a, b) => ({ bars: bars.filter((x) => x.d >= a && x.d <= b), splits: [], currency: 'EUR', name: 'iShares Automation & Robotics UCITS ETF USD (Acc)' }) };
    const mk = (i: number, kind: 'buy' | 'sell') => {
      const amount = kind === 'buy' ? bars[i].c * 7 + 2.95 : bars[i].c * 7 - 2.95;
      return { ...tx(bars[i + 2].d, 7, amount, kind, 'ISHS AUT ETF USD-AC'), price: amount / 7 };
    };
    const s = await identify(net, 'ISHS AUT ETF USD-AC', [mk(20, 'buy'), mk(30, 'sell')], { prefer: ['.MI'], acct: 'EUR', today: '2025-12-01' });
    expect(s?.symbol).toBe('RBOT.MI');
    expect(s?.matched).toBe(2);
  });
});

import { statementInfo } from '../src/lib/core/statement';
describe('statementInfo', () => {
  it('reads Fineco header', () => {
    const g = [['Conto Corrente: 1'], ['Periodo Dal: 01/12/2024 Al: 01/12/2026'], [''], ['Saldo Finale: 1.119,43'], ['Data', 'Importo']];
    expect(statementInfo(g, 4)).toEqual({ closing: 1119.43, from: '2024-12-01', to: '2026-12-01' });
  });
  it('reads balance in next cell', () => {
    expect(statementInfo([['Closing balance', 250.5], ['Date', 'Amount']], 1).closing).toBe(250.5);
  });
  it('ignores notes without numbers', () => {
    expect(statementInfo([['Nota: Il saldo finale del periodo considera solo i movimenti'], ['Data']], 1).closing).toBeNull();
  });
});
