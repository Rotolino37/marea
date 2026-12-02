// Servizio prezzi: sceglie la fonte, mette in cache, salva lo storico nel database.
import type { Series } from '../core/engine';
import { exchangeOfSymbol } from '../core/markets';
import type { Candle, Instrument, Quote } from '../core/types';
import { type Db } from '../data/db';
import { isLive } from '../platform';
import { getMeta, loadPrices, saveQuoteMeta, savePrices, saveSplits } from '../data/repo';
import * as bi from './borsaitaliana';
import { demoDaily, demoIntraday, demoQuote, demoSearch } from './demo';
import * as yahoo from './yahoo';
import { tk } from '../i18n/index.svelte';

export const demoMode = () => !isLive();

export type Period = '1G' | '5G' | '1M' | '3M' | '6M' | 'YTD' | '1A' | '3A' | '5A' | 'MAX';
export type Interval = 'auto' | '5m' | '15m' | '1h' | '1d' | '1wk' | '1mo';
export const PERIODS: Period[] = ['1G', '5G', '1M', '3M', '6M', 'YTD', '1A', '3A', '5A', 'MAX'];
const RANGE: Record<Period, string> = { '1G': '1d', '5G': '5d', '1M': '1mo', '3M': '3mo', '6M': '6mo', YTD: 'ytd', '1A': '1y', '3A': '3y', '5A': '5y', MAX: 'max' };
const AUTO: Record<Period, Exclude<Interval, 'auto'>> = { '1G': '5m', '5G': '15m', '1M': '1h', '3M': '1d', '6M': '1d', YTD: '1d', '1A': '1d', '3A': '1wk', '5A': '1wk', MAX: '1mo' };
export const INTERVAL_LABEL: Record<Interval, string> = { auto: tk('Automatico'), '5m': tk('5 minuti'), '15m': tk('15 minuti'), '1h': tk('1 ora'), '1d': tk('1 giorno'), '1wk': tk('1 settimana'), '1mo': tk('1 mese') };
export function intervalsFor(p: Period): Interval[] {
  if (p === '1G') return ['auto', '5m', '15m', '1h'];
  if (p === '5G') return ['auto', '15m', '1h'];
  if (p === '1M') return ['auto', '1h', '1d'];
  if (p === '3M' || p === '6M' || p === 'YTD' || p === '1A') return ['auto', '1d', '1wk'];
  return ['auto', '1d', '1wk', '1mo'];
}
export const resolveInterval = (p: Period, i: Interval) => (i === 'auto' ? AUTO[p] : i);

const quoteCache = new Map<string, { at: number; q: Quote }>();
const candleCache = new Map<string, { at: number; c: Candle[] }>();

/** Ultimo prezzo: prima la borsa di acquisto (Borsa Italiana per ISIN), poi Yahoo, infine l'ultimo salvato. */
export async function getQuote(db: Db, inst: Pick<Instrument, 'symbol' | 'isin' | 'type'>, preferExchange = true): Promise<Quote> {
  const sym = inst.symbol;
  const hit = quoteCache.get(sym);
  if (hit && Date.now() - hit.at < 15000) return hit.q;
  let q: Quote | null = null;
  const errors: string[] = [];
  if (demoMode()) q = demoQuote(sym);
  else {
    if (preferExchange && inst.isin && sym.endsWith('.MI')) {
      try { q = await bi.quote(inst.isin, sym, /stock|equity|azion/i.test(inst.type || '') ? 'azioni' : 'etf'); }
      catch (e) { errors.push(`Borsa Italiana: ${(e as Error).message}`); }
    }
    if (!q) {
      try {
        const r = await yahoo.chart(sym, '5d', '1d');
        const m = r.meta;
        const closes = r.candles;
        q = {
          symbol: sym, price: m.regularMarketPrice ?? closes[closes.length - 1]?.c ?? null,
          prevClose: m.chartPreviousClose ?? m.previousClose ?? closes[closes.length - 2]?.c ?? null,
          high: m.regularMarketDayHigh ?? null, low: m.regularMarketDayLow ?? null, volume: m.regularMarketVolume ?? null,
          currency: m.currency, time: m.regularMarketTime ?? null, source: 'yahoo',
          exchange: m.fullExchangeName || m.exchangeName || null, name: m.longName || m.shortName || null,
        };
        // con range=5d il "chartPreviousClose" è la chiusura di 5 giorni fa: usa la penultima candela
        if (closes.length >= 2) q.prevClose = closes[closes.length - 2].c;
      } catch (e) { errors.push(`Yahoo: ${(e as Error).message}`); }
    }
    if (q && q.price != null) {
      await saveQuoteMeta(db, sym, { price: q.price, prevClose: q.prevClose, time: q.time, source: q.source, currency: q.currency, exchange: q.exchange, name: q.name });
    } else {
      const m = await getMeta(db, sym);
      q = m?.last_price != null
        ? { symbol: sym, price: m.last_price, prevClose: m.prev_close, currency: m.currency, time: m.last_time, source: 'cache', exchange: m.exchange, name: m.name, error: errors.join(' · ') }
        : { symbol: sym, price: null, prevClose: null, currency: null, time: null, source: 'cache', error: errors.join(' · ') || tk('nessun dato') };
    }
  }
  quoteCache.set(sym, { at: Date.now(), q });
  return q;
}

export function invalidateQuotes() { quoteCache.clear(); }

/** Storico delle chiusure giornaliere (dal database, aggiornato al massimo ogni 6 ore). */
export async function getHistory(db: Db, symbol: string, force = false): Promise<{ series: Series; currency: string | null; error?: string }> {
  if (demoMode()) {
    return { series: demoDaily(symbol).map((c) => [new Date(c.t).toISOString().slice(0, 10), c.c] as [string, number]), currency: demoQuote(symbol).currency };
  }
  const meta = await getMeta(db, symbol);
  const fresh = meta?.history_fetched && Date.now() - new Date(meta.history_fetched + 'Z').getTime() < 6 * 3600_000;
  let error: string | undefined;
  if (!fresh || force) {
    try {
      const r = await yahoo.chart(symbol, 'max', '1d');
      const off = r.meta.gmtoffset || 0;
      const series: Series = r.candles.map((c) => [new Date(c.t + off * 1000).toISOString().slice(0, 10), +c.c.toFixed(6)]);
      await savePrices(db, symbol, series, { currency: r.meta.currency, exchange: r.meta.fullExchangeName || r.meta.exchangeName, name: r.meta.longName || r.meta.shortName });
      if (r.splits.length) await saveSplits(db, symbol, r.splits);
    } catch (e) { error = (e as Error).message; }
  }
  const m2 = await getMeta(db, symbol);
  return { series: await loadPrices(db, symbol), currency: m2?.currency ?? null, error };
}

/** Candele per la scheda dello strumento. */
export async function getCandles(symbol: string, period: Period, interval: Interval): Promise<Candle[]> {
  const iv = resolveInterval(period, interval);
  const key = `${symbol}|${period}|${iv}`;
  const hit = candleCache.get(key);
  const ttl = iv.endsWith('m') || iv === '1h' ? 60_000 : 10 * 60_000;
  if (hit && Date.now() - hit.at < ttl) return hit.c;
  let c: Candle[];
  if (demoMode()) c = demoCandles(symbol, period, iv);
  else c = (await yahoo.chart(symbol, RANGE[period], iv === '1h' ? '60m' : iv)).candles;
  candleCache.set(key, { at: Date.now(), c });
  return c;
}

function demoCandles(symbol: string, period: Period, iv: string): Candle[] {
  if (iv === '5m' || iv === '15m' || iv === '1h') {
    const step = iv === '5m' ? 5 : iv === '15m' ? 15 : 60;
    return demoIntraday(symbol, period === '1G' ? 1 : period === '5G' ? 5 : 22, step);
  }
  const d = demoDaily(symbol);
  const now = Date.now();
  const from: Record<string, number> = { '1M': 31, '3M': 92, '6M': 183, '1A': 366, '3A': 1096, '5A': 1827, MAX: 1e5 };
  let cut = period === 'YTD' ? Date.UTC(new Date().getUTCFullYear(), 0, 1) : now - (from[period] ?? 366) * 864e5;
  const rows = d.filter((x) => x.t >= cut);
  if (iv === '1d') return rows;
  const out: Candle[] = [];
  const keyOf = (t: number) => { const x = new Date(t); return iv === '1mo' ? x.getUTCFullYear() * 12 + x.getUTCMonth() : Math.floor((t / 864e5 + 3) / 7); };
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && keyOf(last.t) === keyOf(r.t)) { last.h = Math.max(last.h, r.h); last.l = Math.min(last.l, r.l); last.c = r.c; last.v += r.v; }
    else out.push({ ...r });
  }
  void cut;
  return out;
}

export async function searchSymbols(q: string) {
  if (demoMode()) return demoSearch(q);
  return yahoo.search(q);
}

/** Simbolo Yahoo proposto per un ISIN/nome e la borsa di acquisto (suffisso). */
export function exchangeLabel(symbol: string): string {
  const ex = exchangeOfSymbol(symbol);
  return ex ? ex.name : symbol.includes('=') ? tk('Cambi') : tk('Altra borsa');
}
