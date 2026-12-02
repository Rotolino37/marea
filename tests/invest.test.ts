import { describe, expect, it } from 'vitest';
import { allocate, idealAmounts, roundWeights } from '../src/lib/core/invest';

const mine = [
  { key: 'XD9U', price: 201.82, value: 7669.16, target: 45 },
  { key: 'XSX6', price: 171.8, value: 4810.4, target: 30 },
  { key: 'XMME', price: 76.812, value: 4301.47, target: 25 },
];

describe('acquisto guidato', () => {
  it('arrotonda i pesi attuali al 5% con somma 100', () => {
    expect(roundWeights([7669.16, 4810.4, 4301.47])).toEqual([45, 30, 25]);
    expect([...roundWeights([1, 1, 1])].sort()).toEqual([30, 35, 35]);
    expect(roundWeights([10, 0]).reduce((a, b) => a + b)).toBe(100);
  });
  it('ribilanciamento: l’importo va ai titoli sottopesati, la somma è l’importo', () => {
    const a = idealAmounts(mine, 400, 'rebalance');
    expect(a.reduce((s, x) => s + x, 0)).toBeCloseTo(400, 6);
    expect(a[1]).toBeGreaterThan(a[0]); // XSX6 è il più sottopesato
    expect(a.every((x) => x >= 0)).toBe(true);
  });
  it('divisione semplice: importo per percentuale', () => {
    expect(idealAmounts(mine, 1000, 'split').map((x) => Math.round(x))).toEqual([450, 300, 250]);
  });
  it('quote intere: non supera l’importo e lascia il resto in liquidità', () => {
    for (const fee of [0, 2.95]) {
      const p = allocate(mine, 400, { mode: 'rebalance', whole: true, fee });
      expect(p.buys.every((b) => Number.isInteger(b.qty))).toBe(true);
      expect(p.spent + p.fees).toBeLessThanOrEqual(400 + 1e-9);
      expect(p.left).toBeGreaterThanOrEqual(0);
      expect(p.left).toBeLessThan(Math.min(...mine.map((m) => m.price)) + 3 * fee + 1e-9);
    }
  });
  it('quote frazionate: usa quasi tutto l’importo', () => {
    const p = allocate(mine, 400, { mode: 'rebalance', whole: false, fee: 0 });
    expect(p.left).toBeLessThan(0.1);
    // dopo l'acquisto i pesi si avvicinano all'obiettivo
    const before = Math.abs(4810.4 / 16781.03 * 100 - 30);
    expect(Math.abs(p.buys[1].afterPct - 30)).toBeLessThan(before);
  });
  it('con commissione alta un acquisto troppo piccolo viene saltato', () => {
    const p = allocate(mine, 300, { mode: 'split', whole: true, fee: 5 });
    expect(p.spent + p.fees).toBeLessThanOrEqual(300);
  });
});

describe('acquisto guidato: casi limite', () => {
  it('titolo nuovo troppo caro: non compra il titolo già sovrappesato', () => {
    const m = [{ key: 'A', price: 128.5, value: 10007, target: 40 }, { key: 'B', price: 77.26, value: 4013, target: 20 }, { key: 'C', price: 169.83, value: 2716, target: 15 }, { key: 'D', price: 201.66, value: 2620, target: 15 }, { key: 'E', price: 612.79, value: 0, target: 10 }];
    const p = allocate(m, 400, { mode: 'rebalance', whole: true, fee: 0 });
    expect(p.buys.find((b) => b.key === 'A')!.qty).toBe(0);
    expect(p.buys.find((b) => b.key === 'E')!.qty).toBe(0);
    expect(p.spent).toBeGreaterThan(300);
  });
});
