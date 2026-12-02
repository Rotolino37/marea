// Dati simulati per l'anteprima nel browser e per le immagini del README. Mai usati nell'app desktop.
import type { Candle, Quote } from '../core/types';

const BASE: Record<string, { p: number; cur: string; name: string; drift: number; vol: number }> = {
  'XDWD.MI': { p: 128.4, cur: 'EUR', name: 'Xtrackers MSCI World UCITS ETF 1C', drift: 0.09, vol: 0.15 },
  'XD9U.MI': { p: 201.5, cur: 'EUR', name: 'Xtrackers MSCI USA UCITS ETF 1C', drift: 0.11, vol: 0.17 },
  'XMME.MI': { p: 77.2, cur: 'EUR', name: 'Xtrackers MSCI Emerging Markets UCITS ETF 1C', drift: 0.05, vol: 0.18 },
  'XSX6.MI': { p: 169.7, cur: 'EUR', name: 'Xtrackers STOXX Europe 600 UCITS ETF 1C', drift: 0.06, vol: 0.14 },
  'SXR8.DE': { p: 612.3, cur: 'EUR', name: 'iShares Core S&P 500 UCITS ETF (Acc)', drift: 0.11, vol: 0.16 },
  'AAPL': { p: 238.1, cur: 'USD', name: 'Apple Inc.', drift: 0.14, vol: 0.27 },
  'EURUSD=X': { p: 1.162, cur: 'USD', name: 'EUR/USD', drift: 0.0, vol: 0.06 },
};

function rng(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }
function hash(s: string) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; }
function gauss(r: () => number) { return Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r()); }

const cache = new Map<string, Candle[]>();

/** Candele giornaliere degli ultimi ~7 anni, costruite a ritroso dal prezzo attuale. */
export function demoDaily(symbol: string): Candle[] {
  const hit = cache.get(symbol);
  if (hit) return hit;
  const b = BASE[symbol] || { p: 100, cur: 'EUR', name: symbol, drift: 0.07, vol: 0.18 };
  const r = rng(hash(symbol));
  const out: Candle[] = [];
  const end = new Date(); end.setUTCHours(16, 30, 0, 0);
  let c = b.p;
  const dv = b.vol / Math.sqrt(252), dd = b.drift / 252;
  for (let t = end.getTime(), n = 0; n < 1800; t -= 864e5) {
    const wd = new Date(t).getUTCDay();
    if (wd === 0 || wd === 6) continue;
    const ret = dd + dv * gauss(r) + (n > 1300 && n < 1340 ? -0.01 : 0) + (n > 400 && n < 420 ? -0.006 : 0);
    const o = c / (1 + ret * 0.6);
    const h = Math.max(o, c) * (1 + Math.abs(gauss(r)) * dv * 0.5);
    const l = Math.min(o, c) * (1 - Math.abs(gauss(r)) * dv * 0.5);
    out.push({ t, o, h, l, c, v: Math.round(800 + r() * 4000) });
    c = c / (1 + ret);
    n++;
  }
  out.reverse();
  cache.set(symbol, out);
  return out;
}

export function demoIntraday(symbol: string, days: number, stepMin: number): Candle[] {
  const daily = demoDaily(symbol).slice(-days);
  const r = rng(hash(symbol + stepMin));
  const out: Candle[] = [];
  const now = Date.now();
  for (const d of daily) {
    const day = new Date(d.t); day.setUTCHours(8, 0, 0, 0);
    const steps = Math.floor((8.5 * 60) / stepMin);
    let p = d.o;
    for (let i = 0; i < steps; i++) {
      const t = day.getTime() + i * stepMin * 60000;
      if (t > now) break;
      const target = d.o + ((d.c - d.o) * (i + 1)) / steps;
      const o = p;
      p = target + (gauss(r) * (d.h - d.l)) / 6;
      p = Math.min(d.h, Math.max(d.l, p));
      out.push({ t, o, h: Math.max(o, p) * (1 + r() * 0.0006), l: Math.min(o, p) * (1 - r() * 0.0006), c: p, v: Math.round(r() * 300) });
    }
  }
  return out;
}

export function demoQuote(symbol: string): Quote {
  const d = demoDaily(symbol);
  const last = d[d.length - 1], prev = d[d.length - 2];
  const wiggle = 1 + Math.sin(Date.now() / 20000) * 0.0008;
  const b = BASE[symbol];
  return { symbol, price: last.c * wiggle, prevClose: prev.c, open: last.o, high: last.h, low: last.l, volume: last.v,
    currency: b?.cur || 'EUR', time: Math.floor(Date.now() / 1000) - 60, source: 'demo', exchange: 'Demo', name: b?.name || symbol,
    fundCurrency: symbol === 'XD9U.MI' || symbol === 'XMME.MI' ? 'USD' : null };
}

export function demoSearch(q: string) {
  const ql = q.toLowerCase();
  const all = Object.entries(BASE).filter(([s]) => !s.includes('=')).map(([symbol, b]) => ({ symbol, name: b.name, exchange: symbol.endsWith('.MI') ? 'Milan' : symbol.endsWith('.DE') ? 'XETRA' : 'NASDAQ', type: symbol === 'AAPL' ? 'EQUITY' : 'ETF' }));
  const hits = all.filter((x) => x.symbol.toLowerCase().includes(ql) || x.name.toLowerCase().includes(ql) || ql.split(/\s+/).some((w) => w.length > 2 && x.name.toLowerCase().includes(w)));
  return hits.length ? hits : all;
}

export const DEMO_NAMES = BASE;
