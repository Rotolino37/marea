// Ricerca e verifica automatica dei titoli non ancora collegati.
import type { Series } from '../core/engine';
import { exchangeByCode, exchangeOfSymbol } from '../core/markets';
import { checkTrades, knownAlias, pickBest, searchName, type Scored } from '../core/recognize';
import type { Tx } from '../core/types';
import { demoDaily } from './demo';
import { demoMode, searchSymbols } from './service';
import * as yahoo from './yahoo';

export interface Suggestion {
  alias: string; symbol: string; name: string; isin: string | null; fund: string | null; type: string | null;
  matched: number; total: number; avgDev: number; confident: boolean; source: 'known' | 'search';
}

const closes = new Map<string, Promise<Series>>();
function dailyCloses(symbol: string): Promise<Series> {
  let p = closes.get(symbol);
  if (!p) {
    p = demoMode()
      ? Promise.resolve(demoDaily(symbol).map((c) => [new Date(c.t).toISOString().slice(0, 10), c.c] as [string, number]))
      : yahoo.chart(symbol, '10y', '1d').then((r) => {
          const off = (r.meta.gmtoffset || 0) * 1000;
          return r.candles.map((c) => [new Date(c.t + off).toISOString().slice(0, 10), c.c] as [string, number]);
        });
    p.catch(() => closes.delete(symbol));
    closes.set(symbol, p);
  }
  return p;
}

/**
 * Per un titolo dell'estratto conto cerca i candidati (dizionario, ISIN, nome) e li verifica sui prezzi pagati.
 * preferSuffixes: borse già usate negli altri titoli (es. ".MI"), per scegliere fra listini equivalenti.
 */
export async function recognize(alias: string, trades: Tx[], preferSuffixes: string[]): Promise<Suggestion | null> {
  const points = trades.filter((t) => t.quantity && t.quantity > 0 && (t.kind === 'buy' || t.kind === 'sell'))
    .map((t) => ({ date: t.date, unit: Math.abs(t.amount) / t.quantity! }));
  if (!points.length) return null;
  const isin = trades.find((t) => t.isin)?.isin || null;
  const exCode = trades.find((t) => t.exchange)?.exchange || null;
  const prefEx = exchangeByCode(exCode);
  const known = knownAlias(alias);

  const cands = new Map<string, { name: string; type: string | null; source: 'known' | 'search' }>();
  if (known) cands.set(known.symbol, { name: known.name, type: 'ETF', source: 'known' });
  const queries = [known?.isin, isin, searchName(alias)].filter((q): q is string => !!q && q.length > 2);
  for (const q of [...new Set(queries)]) {
    try {
      for (const h of (await searchSymbols(q)).slice(0, 8)) {
        if (!['ETF', 'EQUITY', 'MUTUALFUND'].includes(h.type)) continue;
        if (!cands.has(h.symbol)) cands.set(h.symbol, { name: h.name, type: h.type, source: 'search' });
      }
    } catch { /* ricerca non disponibile: restano gli altri candidati */ }
    if (cands.size >= 10) break;
  }

  const scored: (Scored & { meta: { name: string; type: string | null; source: 'known' | 'search' } })[] = [];
  await Promise.all([...cands.entries()].slice(0, 10).map(async ([symbol, meta]) => {
    try {
      const s = await dailyCloses(symbol);
      const ex = exchangeOfSymbol(symbol);
      const suffix = symbol.includes('.') ? symbol.slice(symbol.lastIndexOf('.')) : '';
      const preferred = (prefEx && ex?.id === prefEx.id) || (!prefEx && preferSuffixes.includes(suffix));
      scored.push({ symbol, name: meta.name, check: checkTrades(points, s), preferred: !!preferred, meta });
    } catch { /* storico non disponibile */ }
  }));
  const { best, confident } = pickBest(scored);
  if (!best) return null;
  const m = scored.find((x) => x.symbol === best.symbol)!.meta;
  return {
    alias, symbol: best.symbol, name: best.name, isin: known?.isin || isin, fund: known?.fund || null,
    type: m.type === 'EQUITY' ? 'Azione' : m.type === 'ETF' ? 'ETF' : m.type,
    matched: best.check.matched, total: best.check.total, avgDev: best.check.avgDev, confident, source: m.source,
  };
}
