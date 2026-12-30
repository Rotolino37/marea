import { describe, expect, it } from 'vitest';
import { dataset, logReturns, portfolioRisk, riskOf, Scaler, temporalSplit, walkForward } from '../src/lib/core/quant';
import type { Series } from '../src/lib/core/engine';

function rng(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());
const day = (i: number) => new Date(Date.UTC(2020, 0, 1) + i * 864e5).toISOString().slice(0, 10);
const walk = (n: number, seed: number, ar = 0) => { const r = rng(seed); let p = 100, last = 0; const out = [p]; for (let i = 1; i < n; i++) { last = ar * last + 0.01 * gauss(r); p *= Math.exp(last); out.push(p); } return out; };

describe('niente sguardi al futuro', () => {
  it('la divisione è temporale, con un intervallo di separazione', () => {
    const s = temporalSplit(100, 5);
    expect(s).toEqual({ train: [0, 60], valid: [65, 80], test: [85, 100] });
  });
  it('lo scaler usa solo le righe su cui è stato adattato', () => {
    const s = Scaler.fit([[1], [3]]);
    expect(s.apply([[1000]])[0][0]).toBeGreaterThan(500);
    expect(Scaler.fit([[0], [10]], 'minmax').apply([[20]])[0][0]).toBe(2);
  });
  it('cambiare il futuro non cambia le variabili di oggi, e non dipendono dal livello del prezzo', () => {
    const p = walk(200, 7);
    const a = dataset(p), b = dataset([...p.slice(0, 150), ...p.slice(150).map((v) => v * 3)]);
    expect(b.x.slice(0, 80)).toEqual(a.x.slice(0, 80));
    const scaled = dataset(p.map((v) => v * 1000));
    scaled.x[10].forEach((v, j) => expect(v).toBeCloseTo(a.x[10][j], 9));
  });
  it('rendimenti logaritmici additivi', () => {
    expect(logReturns([100, 110, 121]).reduce((x, y) => x + y, 0)).toBeCloseTo(Math.log(1.21), 12);
  });
});

describe('confronto con il prezzo di ieri', () => {
  it('su una passeggiata casuale non dichiara mai un segnale', () => {
    const v = [1, 2, 3, 4, 5, 6, 7, 8].map((s) => walkForward(walk(1500, s * 97)).verdict);
    expect(v.filter((x) => x === 'signal').length).toBe(0);
  });
  it('riconosce una dipendenza reale e la misura contro la persistenza', () => {
    const f = walkForward(walk(2500, 11, 0.45));
    expect(f.verdict).toBe('signal');
    expect(f.skill).toBeGreaterThan(0.08);
    expect(f.next).not.toBeNull();
  });
  it('senza abbastanza storia non si pronuncia', () => {
    expect(walkForward(walk(200, 3)).verdict).toBe('short');
  });
});

describe('rischio', () => {
  const s = (p: number[]): Series => p.map((v, i) => [day(i), v]);
  it('volatilità e perdita massima', () => {
    const r = riskOf(s(walk(1000, 5)))!;
    expect(r.volatility).toBeGreaterThan(0.13);
    expect(r.volatility).toBeLessThan(0.19);
    expect(r.maxDrawdown).toBeLessThan(0);
  });
  it('i contributi al rischio sommano a uno', () => {
    const p = portfolioRisk([{ key: 'a', weight: 70, series: s(walk(600, 5)) }, { key: 'b', weight: 30, series: s(walk(600, 9)) }])!;
    expect(p.contributions.reduce((x, c) => x + c.share, 0)).toBeCloseTo(1, 9);
    expect(p.diversification).toBeGreaterThan(0.1);
  });
});

describe('controllo dei dati', () => {
  const tx = (date: string, amount: number) => ({ date, amount, kind: amount > 0 ? 'deposit' : 'withdrawal' });
  const run = async (txs: { date: string; amount: number; kind: string }[]) => {
    const { checkData } = await import('../src/lib/core/quality');
    return checkData({ positions: [], closed: [], txs, hasCashFlows: true } as never).filter((x) => x.key === 'cash').map((x) => x.names[0]);
  };
  it('la liquidità negativa conta solo se dura oltre i giorni di regolamento', async () => {
    expect(await run([tx('2026-01-05', -500), tx('2026-01-05', 600)])).toEqual([]);
    expect(await run([tx('2026-01-05', -500), tx('2026-01-08', 600)])).toEqual([]);
    expect(await run([tx('2026-01-05', -500), tx('2026-02-08', 600)])).toEqual(['2026-01-05']);
    expect(await run([tx('2026-01-05', 100), tx('2026-02-05', -500)])).toEqual(['2026-02-05']);
  });
});
