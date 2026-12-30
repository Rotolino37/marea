import type { Candle } from '../core/types';
import { getJson, NetError } from './http';
import { t } from '../i18n/index.svelte';

export interface ChartMeta {
  currency: string | null; exchangeName?: string; fullExchangeName?: string; instrumentType?: string;
  regularMarketPrice?: number; chartPreviousClose?: number; previousClose?: number; regularMarketTime?: number;
  regularMarketDayHigh?: number; regularMarketDayLow?: number; regularMarketVolume?: number;
  longName?: string; shortName?: string; exchangeTimezoneName?: string; gmtoffset?: number;
}
export interface ChartResult { meta: ChartMeta; candles: Candle[]; splits: { date: string; ratio: number }[]; dividends: { date: string; amount: number }[] }

export async function chart(symbol: string, range: string, interval: string): Promise<ChartResult> {
  const base = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`;
  const tail = `interval=${interval}&includePrePost=false&events=div%2Csplit`;
  let d = await getJson<any>(`${base}?range=${range}&${tail}`);
  const got = d?.chart?.result?.[0]?.meta?.dataGranularity;
  if (range === 'max' && interval === '1d' && got && got !== '1d')
    d = await getJson<any>(`${base}?period1=0&period2=${Math.floor(Date.now() / 1000)}&${tail}`).catch(() => d);
  const res = d?.chart?.result?.[0];
  if (!res) throw new NetError(d?.chart?.error?.description || t('simbolo non trovato'));
  const ts: number[] = res.timestamp || [];
  const qq = res.indicators?.quote?.[0] || {};
  const candles: Candle[] = [];
  for (let i = 0; i < ts.length; i++) {
    const c = qq.close?.[i];
    if (c == null) continue;
    const o = qq.open?.[i] ?? c, h = qq.high?.[i] ?? Math.max(o, c), l = qq.low?.[i] ?? Math.min(o, c);
    candles.push({ t: ts[i] * 1000, o, h, l, c, v: qq.volume?.[i] ?? 0 });
  }
  const off = (res.meta?.gmtoffset || 0) * 1000;
  const splits = Object.values<any>(res.events?.splits || {})
    .filter((x) => x.numerator > 0 && x.denominator > 0)
    .map((x) => ({ date: new Date(x.date * 1000 + off).toISOString().slice(0, 10), ratio: x.numerator / x.denominator }));
  const dividends = Object.values<any>(res.events?.dividends || {})
    .filter((x) => x.amount > 0)
    .map((x) => ({ date: new Date(x.date * 1000 + off).toISOString().slice(0, 10), amount: +x.amount }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  return { meta: res.meta || {}, candles, splits, dividends };
}

export interface SearchHit { symbol: string; name: string; exchange: string; type: string }

export async function search(q: string): Promise<SearchHit[]> {
  const d = await getJson<any>(`https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=20&newsCount=0&listsCount=0`);
  return (d?.quotes || [])
    .filter((x: any) => ['ETF', 'EQUITY', 'MUTUALFUND', 'INDEX', 'CRYPTOCURRENCY', 'CURRENCY', 'FUTURE'].includes(x.quoteType))
    .map((x: any) => ({ symbol: x.symbol, name: x.longname || x.shortname || '', exchange: x.exchDisp || x.exchange || '', type: x.quoteType }));
}
