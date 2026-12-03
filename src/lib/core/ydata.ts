import type { Hist, Hit } from './identify';

const enc = encodeURIComponent;
const Q1 = 'https://query1.finance.yahoo.com';

export const yurl = {
  lookup: (q: string, start = 0) => `${Q1}/v1/finance/lookup?formatted=false&lang=en-US&region=IT&query=${enc(q)}&type=all&count=100&start=${start}`,
  search: (q: string) => `https://query2.finance.yahoo.com/v1/finance/search?q=${enc(q)}&quotesCount=20&newsCount=0&listsCount=0`,
  history: (s: string, from: string, to: string) =>
    `${Q1}/v8/finance/chart/${enc(s)}?period1=${Math.floor(Date.parse(from) / 1000)}&period2=${Math.floor(Date.parse(to) / 1000) + 86400}&interval=1d&events=split&includePrePost=false`,
  closes: (symbols: string[], range: string) => `${Q1}/v7/finance/spark?symbols=${symbols.map(enc).join(',')}&range=${range}&interval=1d`,
};

export function parseLookup(d: any): { hits: Hit[]; total: number } {
  const r = d?.finance?.result?.[0];
  const hits: Hit[] = (r?.documents || []).map((x: any) => ({
    symbol: x.symbol, name: x.shortName || x.longName || '', exchange: x.exchange || '',
    type: String(x.quoteType || '').toUpperCase(), price: typeof x.regularMarketPrice === 'number' ? x.regularMarketPrice : null,
  }));
  return { hits, total: r?.total ?? hits.length };
}

export function parseSearch(d: any): Hit[] {
  return (d?.quotes || []).filter((x: any) => x.symbol).map((x: any) => ({
    symbol: x.symbol, name: x.longname || x.shortname || '', exchange: x.exchDisp || x.exchange || '', type: String(x.quoteType || ''), price: null,
  }));
}

function bars(res: any, closesOnly: boolean): Hist {
  const ts: number[] = res?.timestamp || [];
  const q = res?.indicators?.quote?.[0] || {};
  const off = (res?.meta?.gmtoffset || 0) * 1000;
  const out: Hist['bars'] = [];
  for (let i = 0; i < ts.length; i++) {
    const c = q.close?.[i];
    if (c == null || !(c > 0)) continue;
    const d = new Date(ts[i] * 1000 + off).toISOString().slice(0, 10);
    const h = closesOnly ? c : q.high?.[i] ?? c, l = closesOnly ? c : q.low?.[i] ?? c, o = closesOnly ? c : q.open?.[i] ?? c;
    const bar = { d, o, h: Math.max(h, c, o), l: Math.min(l, c, o), c, v: closesOnly ? undefined : q.volume?.[i] ?? undefined };
    if (out.length && out[out.length - 1].d === d) out[out.length - 1] = bar; else out.push(bar);
  }
  const splits = Object.values<any>(res?.events?.splits || {})
    .filter((x) => x.numerator > 0 && x.denominator > 0)
    .map((x) => ({ date: new Date(x.date * 1000 + off).toISOString().slice(0, 10), ratio: x.numerator / x.denominator }));
  const m = res?.meta || {};
  return { bars: out, splits, currency: m.currency ?? null, name: m.longName || m.shortName || null };
}

export function parseChart(d: any): Hist {
  const res = d?.chart?.result?.[0];
  if (!res) throw new Error(d?.chart?.error?.description || 'no data');
  return bars(res, false);
}

export function parseSpark(d: any): Record<string, Hist> {
  const out: Record<string, Hist> = {};
  for (const r of d?.spark?.result || []) {
    const resp = r.response?.[0];
    if (resp) out[r.symbol] = bars(resp, true);
  }
  return out;
}
