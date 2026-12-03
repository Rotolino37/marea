import { identify, type Ctx, type Hist, type Listed, type ListedCode, type Listing, type Net, type Suggestion } from '../core/identify';
import type { Tx } from '../core/types';
import { parseChart, parseLookup, parseSearch, parseSpark, yurl } from '../core/ydata';
import { demoDaily, demoSearch } from './demo';
import { getText, NetError } from './http';
import { demoMode } from './service';

export type { Suggestion } from '../core/identify';

export function parseListed(html: string): Listed[] {
  const out: Listed[] = [];
  const re = /scheda\.html\?code=([A-Z]{2}[A-Z0-9]{9}\d)(?:&amp;|&)mic=([A-Z0-9]*)[^"]*"[^>]*?title="([^"]+)"/g;
  for (let m; (m = re.exec(html)); ) if (!out.some((x) => x.isin === m![1] && x.mic === m![2])) out.push({ isin: m[1], mic: m[2], name: m[3] });
  return out;
}

async function listedCode(r: Listed): Promise<ListedCode | null> {
  const url = /^(ETFP|ETCP)$/.test(r.mic)
    ? `https://www.borsaitaliana.it/borsa/${r.mic === 'ETCP' ? 'etc-etn' : 'etf'}/scheda/${r.isin}-${r.mic}.html?lang=it`
    : `https://www.borsaitaliana.it/borsa/azioni/scheda/${r.isin}.html?lang=it`;
  const text = (await fetchText(url)).replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
  const code = text.match(/Codice Alfanumerico\s*([A-Z0-9]{1,12})\b/i)?.[1];
  if (!code) return null;
  const ter = text.match(/Commissioni totali annue\s*([\d.,]+)\s*%/i)?.[1];
  return { code: code.toUpperCase(), fund: text.match(/Valuta di Denominazione\s*([A-Z]{3})\b/)?.[1] ?? null, ter: ter ? parseFloat(ter.replace(',', '.')) : null };
}

export function parseListings(html: string): Listing[] {
  const out: Listing[] = [];
  const re = /etf-trade-data-panel_row-([a-z0-9]+)_ticker">\s*([^<]*?)\s*</g;
  for (let m; (m = re.exec(html)); ) {
    const mic = m[1];
    const cur = html.match(new RegExp(`etf-trade-data-panel_row-${mic}_trade-currency">\\s*([A-Z]{3})`))?.[1] ?? '';
    if (!out.some((x) => x.mic === mic)) out.push({ mic, ticker: m[2].trim(), currency: cur });
  }
  return out;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const lanes = new Map<string, { active: number; last: number }>();
async function throttled<T>(host: string, fn: () => Promise<T>): Promise<T> {
  const lane = lanes.get(host) ?? { active: 0, last: 0 };
  lanes.set(host, lane);
  while (lane.active >= 3 || Date.now() - lane.last < 120) await sleep(40);
  lane.active++; lane.last = Date.now();
  try { return await fn(); } finally { lane.active--; }
}

const cache = new Map<string, { at: number; p: Promise<string> }>();
function fetchText(url: string, timeout = 15000): Promise<string> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < 30 * 60_000) return hit.p;
  const host = new URL(url).hostname;
  const p = (async () => {
    for (let attempt = 0; ; attempt++) {
      try { return await throttled(host, () => getText(url, timeout)); }
      catch (e) {
        const st = (e as NetError).status;
        const max = st === 429 ? 3 : st != null && st >= 500 ? 2 : st == null ? 1 : 0;
        if (attempt >= max) throw e;
        await sleep(st === 429 ? 2500 * (attempt + 1) : 800 * (attempt + 1));
      }
    }
  })();
  cache.set(url, { at: Date.now(), p });
  p.catch(() => cache.delete(url));
  return p;
}
const fetchJson = async (url: string) => { const t = await fetchText(url); try { return JSON.parse(t); } catch { throw new NetError('risposta non valida'); } };

export const justetfPage = (isin: string) => fetchText(`https://www.justetf.com/it/etf-profile.html?isin=${encodeURIComponent(isin)}`, 25000);

export const liveNet: Net = {
  lookup: async (q, start = 0) => parseLookup(await fetchJson(yurl.lookup(q, start))),
  search: async (q) => parseSearch(await fetchJson(yurl.search(q))),
  history: async (s, from, to) => parseChart(await fetchJson(yurl.history(s, from, to))),
  closes: async (symbols, range) => parseSpark(await fetchJson(yurl.closes(symbols, range))),
  listedCode,
  listings: async (isin) => parseListings(await justetfPage(isin)),
  listed: async (q) => parseListed(await fetchText(`https://www.borsaitaliana.it/borsa/searchengine/search.html?q=${encodeURIComponent(q)}&lang=it`)),
};

const demoHist = (s: string): Hist => ({
  bars: demoDaily(s).map((c) => ({ d: new Date(c.t).toISOString().slice(0, 10), o: c.o, h: c.h, l: c.l, c: c.c })), splits: [], currency: 'EUR', name: null,
});
export const demoNet: Net = {
  lookup: async (q) => { const hits = demoSearch(q).map((h) => ({ ...h, price: null })); return { hits, total: hits.length }; },
  search: async (q) => demoSearch(q).map((h) => ({ ...h, price: null })),
  history: async (s, from, to) => { const h = demoHist(s); return { ...h, bars: h.bars.filter((b) => b.d >= from && b.d <= to) }; },
  closes: async (symbols) => Object.fromEntries(symbols.map((s) => [s, demoHist(s)])),
};

export function recognize(alias: string, trades: Tx[], ctx: Ctx): Promise<Suggestion | null> {
  return identify(demoMode() ? demoNet : liveNet, alias, trades, ctx);
}
