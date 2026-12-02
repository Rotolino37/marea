// Riconoscimento dei titoli: i prezzi pagati devono coincidere con le chiusure di quel giorno sulla borsa candidata.
import { valueAt, type Series } from './engine';
import { norm } from './parse';

/** Nomi abbreviati usati dalle banche, verificati su estratti reali. Chiave: norm(nome). */
export const KNOWN_ALIASES: Record<string, { symbol: string; isin: string; name: string; fund: string }> = {
  'xtra usa usd 1c ac': { symbol: 'XD9U.MI', isin: 'IE00BJ0KDR00', name: 'Xtrackers MSCI USA UCITS ETF 1C', fund: 'USD' },
  'xtr sto e 600 1cc': { symbol: 'XSX6.MI', isin: 'LU0328475792', name: 'Xtrackers Stoxx Europe 600 UCITS ETF 1C', fund: 'EUR' },
  'xtr msci em mkt cl1': { symbol: 'XMME.MI', isin: 'IE00BTJRMP35', name: 'Xtrackers MSCI Emerging Markets UCITS ETF 1C', fund: 'USD' },
  'xtr msci usd 1c acc': { symbol: 'XMME.MI', isin: 'IE00BTJRMP35', name: 'Xtrackers MSCI Emerging Markets UCITS ETF 1C', fund: 'USD' },
};

export function knownAlias(alias: string) { return KNOWN_ALIASES[norm(alias)] || null; }

/** Nome ripulito per la ricerca testuale ("XTR STO E 600 1CC" → "XTR STO E 600"). */
export function searchName(alias: string): string {
  return alias.replace(/\b(ucits|etf|1c|1cc|1d|acc|ac|cl1|dist|eur|usd|qta.*)\b/gi, ' ').replace(/[-/]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export interface TradePoint { date: string; unit: number }
export interface Check { matched: number; total: number; avgDev: number; maxDev: number }

/**
 * Quante operazioni hanno un prezzo unitario compatibile con la chiusura del giorno.
 * Tolleranza 3% (commissioni e oscillazione intraday); conta anche lo scarto medio.
 */
export function checkTrades(trades: TradePoint[], series: Series, tol = 0.03): Check {
  let matched = 0, sum = 0, max = 0, n = 0;
  for (const t of trades) {
    const close = valueAt(series, t.date);
    if (!close) continue;
    const dev = Math.abs(t.unit / close - 1);
    n++; sum += dev; max = Math.max(max, dev);
    if (dev <= tol) matched++;
  }
  return { matched, total: trades.length, avgDev: n ? sum / n : 1, maxDev: max };
}

export interface Scored { symbol: string; name: string; check: Check; preferred: boolean }

/**
 * Sceglie il candidato: tutte (o quasi) le operazioni devono coincidere.
 * Fra candidati equivalenti (stesso ETF su due borse in euro) vince la borsa preferita,
 * poi lo scarto medio minore.
 */
export function pickBest(list: Scored[]): { best: Scored | null; confident: boolean } {
  const ok = list.filter((c) => c.check.total > 0 && c.check.matched / c.check.total >= 0.8 && c.check.avgDev < 0.02);
  if (!ok.length) return { best: null, confident: false };
  ok.sort((a, b) => a.check.avgDev - b.check.avgDev);
  const top = ok[0];
  const close = ok.filter((c) => c.check.avgDev - top.check.avgDev < 0.004);
  const best = close.find((c) => c.preferred) || top;
  const confident = best.check.matched === best.check.total || best.check.matched >= 3;
  return { best, confident };
}
