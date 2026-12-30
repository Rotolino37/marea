import { api, isLive, isServer } from '../platform';

type FeedRes = { url: string; body?: string; error?: string };
async function summary(symbols: string[]): Promise<any[]> {
  if (isServer()) return api<any[]>('/api/markets/summary', { body: { symbols } });
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<any[]>('yahoo_summary', { symbols });
}
async function yget(path: string): Promise<any> {
  if (isServer()) return api('/api/markets/yahoo', { body: { path } });
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke('yahoo_get', { path });
}
async function feedBodies(urls: string[]): Promise<FeedRes[]> {
  if (isServer()) return api<FeedRes[]>('/api/markets/feeds', { body: { urls } });
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<FeedRes[]>('fetch_feeds', { urls });
}
import { app } from './app.svelte';
import { FEEDS, STOCKS, stockBySymbol } from '../market/universe';
import { demoDaily } from '../market/demo';

export interface MQuote { symbol: string; price: number; prev: number | null; pct: number | null; currency: string | null; time: number | null; spark: number[]; name?: string }
export type Rating = 'strong_buy' | 'buy' | 'hold' | 'sell';
export interface Consensus { symbol: string; name?: string | null; rating?: Rating | null; mean?: number | null; analysts?: number | null; target?: number | null; marketCap?: number | null; fetched: number; targetFetched?: number; error?: string }
export type StockList = 'trending' | 'most_actives' | 'day_gainers' | 'day_losers' | 'all';
export interface NewsItem { id: string; title: string; link: string; source: string; sourceId: string; lang: string; date: number; summary: string }
export interface WatchItem { symbol: string; name: string; kind: 'stock' | 'commodity' | 'fund' }

const DAY = 864e5;
const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

export function ratingOf(key: string | null | undefined): Rating | null {
  if (!key) return null;
  if (key === 'strong_buy') return 'strong_buy';
  if (key === 'buy') return 'buy';
  if (key === 'hold') return 'hold';
  if (/sell|underperform/.test(key)) return 'sell';
  return null;
}

export function ratingFromLabel(label: string | null | undefined): { mean: number; rating: Rating } | null {
  const m = /^\s*([\d.]+)\s*-\s*(.+)$/.exec(label || '');
  if (!m) return null;
  const mean = parseFloat(m[1]), word = m[2].toLowerCase();
  const rating: Rating = word.includes('strong buy') ? 'strong_buy' : word.includes('buy') || word.includes('outperform') ? 'buy' : word.includes('hold') || word.includes('neutral') ? 'hold' : 'sell';
  return Number.isFinite(mean) ? { mean, rating } : null;
}

function parseSparkV7(d: any): MQuote[] {
  const out: MQuote[] = [];
  for (const r of d?.spark?.result || []) {
    const resp = r.response?.[0];
    if (!resp) continue;
    const m = resp.meta || {};
    const closes: number[] = (resp.indicators?.quote?.[0]?.close || []).filter((x: number | null) => x != null);
    const ts: number[] = resp.timestamp || [];
    out.push(build(r.symbol, m, closes, ts));
  }
  return out;
}

function build(symbol: string, m: any, closes: number[], ts: number[]): MQuote {
  const price = m.regularMarketPrice ?? closes[closes.length - 1];
  const lastDay = ts.length ? new Date(ts[ts.length - 1] * 1000).toDateString() : '';
  const mktDay = m.regularMarketTime ? new Date(m.regularMarketTime * 1000).toDateString() : lastDay;
  const prev = m.previousClose ?? (closes.length > 1 ? (lastDay === mktDay ? closes[closes.length - 2] : closes[closes.length - 1]) : null);
  return { symbol, price, prev, pct: prev ? (price / prev - 1) * 100 : null, currency: m.currency ?? null, time: m.regularMarketTime ?? null, spark: closes.slice(-30), name: m.longName || m.shortName };
}

class Markets {
  quotes = $state<Record<string, MQuote>>({});
  consensus = $state<Record<string, Consensus>>({});
  news = $state<NewsItem[]>([]);
  feedErrors = $state<Record<string, string>>({});
  busy = $state(false);
  newsBusy = $state(false);
  consensusBusy = $state(false);
  updated = $state(0);
  sheet = $state<{ symbol: string; name?: string; kind?: 'stock' | 'commodity' | 'fund' } | null>(null);
  openSheet(symbol: string, name?: string, kind?: 'stock' | 'commodity' | 'fund') { this.sheet = { symbol, name, kind }; }
  private newsAt = 0;

  get watchlist(): WatchItem[] { try { return JSON.parse(app.settings.watchlist || '[]'); } catch { return []; } }
  watched(symbol: string) { return this.watchlist.some((w) => w.symbol === symbol); }
  async toggleWatch(item: WatchItem) {
    const l = this.watchlist;
    const next = l.some((w) => w.symbol === item.symbol) ? l.filter((w) => w.symbol !== item.symbol) : [...l, item];
    await app.saveSetting('watchlist', JSON.stringify(next));
    if (!this.quotes[item.symbol]) this.loadQuotes([item.symbol]);
  }

  async loadQuotes(symbols: string[]) {
    const list = [...new Set(symbols)].filter(Boolean);
    if (!list.length) return;
    if (!isLive()) {
      const q = { ...this.quotes };
      for (const s of list) {
        const d = demoDaily(s).slice(-31);
        const closes = d.map((c) => c.c);
        const price = closes[closes.length - 1], prev = closes[closes.length - 2];
        q[s] = { symbol: s, price, prev, pct: (price / prev - 1) * 100, currency: s.endsWith('.MI') || s.endsWith('.DE') ? 'EUR' : 'USD', time: Math.floor(Date.now() / 1000), spark: closes.slice(-30) };
      }
      this.quotes = q; this.updated = Date.now();
      return;
    }
    this.busy = true;
    try {
      const { getJson } = await import('../market/http');
      const { chart } = await import('../market/yahoo');
      const got: MQuote[] = [];
      for (let i = 0; i < list.length; i += 20) {
        const part = list.slice(i, i + 20);
        try {
          const d = await getJson<any>(`https://query1.finance.yahoo.com/v7/finance/spark?symbols=${part.map(encodeURIComponent).join(',')}&range=1mo&interval=1d`);
          got.push(...parseSparkV7(d));
        } catch {}
      }
      const missing = list.filter((s) => !got.some((g) => g.symbol === s));
      for (let i = 0; i < missing.length; i += 6) {
        const res = await Promise.all(missing.slice(i, i + 6).map(async (s) => {
          try { const c = await chart(s, '1mo', '1d'); return build(s, c.meta, c.candles.map((x) => x.c), c.candles.map((x) => x.t / 1000)); } catch { return null; }
        }));
        got.push(...res.filter((x): x is MQuote => !!x));
      }
      const q = { ...this.quotes };
      for (const g of got) if (g.price) q[g.symbol] = g;
      this.quotes = q; this.updated = Date.now();
    } finally { this.busy = false; }
  }

  lists = $state<Partial<Record<StockList, string[]>>>({});
  private listAt: Partial<Record<StockList, number>> = {};

  get trending() { return this.lists.trending || []; }

  async loadList(kind: StockList, force = false): Promise<string[]> {
    if (kind === 'all') return STOCKS.map((s) => s.symbol);
    if (!force && this.lists[kind]?.length && Date.now() - (this.listAt[kind] || 0) < 5 * 60_000) return this.lists[kind]!;
    let syms: string[] = [];
    if (isLive()) {
      try {
        const d = kind === 'trending'
          ? await yget('/v1/finance/trending/US?count=50')
          : await yget(`/v1/finance/screener/predefined/saved?scrIds=${kind}&count=100&formatted=false`);
        const quotes: any[] = d?.finance?.result?.[0]?.quotes || [];
        syms = quotes.filter((q) => !q.quoteType || q.quoteType === 'EQUITY').map((q) => String(q.symbol)).filter((x) => /^[A-Z][A-Z.-]{0,6}$/.test(x));
        this.absorb(quotes);
      } catch { syms = []; }
    }
    if (!syms.length) {
      const all = STOCKS.map((s) => s.symbol);
      syms = kind === 'trending' ? all.slice(0, 40) : [...all].sort((a, b) => (hash(a + kind) % 997) - (hash(b + kind) % 997)).slice(0, 60);
    }
    this.lists = { ...this.lists, [kind]: [...new Set(syms)] };
    this.listAt[kind] = Date.now();
    return this.lists[kind]!;
  }

  private absorb(quotes: any[]) {
    const c = { ...this.consensus };
    let n = 0;
    for (const q of quotes) {
      if (!q?.symbol) continue;
      const r = ratingFromLabel(q.averageAnalystRating);
      const prev = c[q.symbol];
      c[q.symbol] = { ...prev, symbol: q.symbol, name: q.longName || q.shortName || prev?.name, marketCap: q.marketCap ?? prev?.marketCap ?? null,
        rating: r?.rating ?? prev?.rating ?? null, mean: r?.mean ?? prev?.mean ?? null, fetched: Date.now(), error: undefined };
      n++;
    }
    if (n) this.consensus = c;
  }

  async loadConsensus(symbols: string[]) {
    let cache: Record<string, Consensus> = {};
    try { cache = JSON.parse(app.settings.mk_consensus || '{}'); } catch {}
    this.consensus = { ...cache, ...this.consensus };
    const stale = [...new Set(symbols)].filter((s) => !s.includes('=') && !(this.consensus[s] && Date.now() - this.consensus[s].fetched < (this.consensus[s].error ? 15 * 60_000 : DAY)));
    if (!stale.length || this.consensusBusy) return;
    if (!isLive()) {
      const c = { ...this.consensus };
      for (const s of stale) {
        const h = hash(s), mean = 1.4 + (h % 220) / 100;
        c[s] = { symbol: s, name: stockBySymbol.get(s)?.name, rating: mean < 1.8 ? 'strong_buy' : mean < 2.5 ? 'buy' : mean < 3.3 ? 'hold' : 'sell', mean, analysts: 8 + (h % 40), target: (this.quotes[s]?.price || 100) * (0.9 + (h % 40) / 100), marketCap: (h % 3000) * 1e9 + 20e9, fetched: Date.now() };
      }
      this.consensus = c;
      return;
    }
    this.consensusBusy = true;
    try {
      for (let i = 0; i < stale.length; i += 50) {
        const d = await yget(`/v7/finance/quote?symbols=${encodeURIComponent(stale.slice(i, i + 50).join(','))}`);
        this.absorb(d?.quoteResponse?.result || []);
      }
      const now = Date.now();
      const needTarget = [...new Set(symbols)].filter((s) => this.consensus[s]?.rating && !(this.consensus[s].targetFetched && now - this.consensus[s].targetFetched! < DAY)).slice(0, 30);
      for (let i = 0; i < needTarget.length; i += 10) {
        const res = await summary(needTarget.slice(i, i + 10));
        const c = { ...this.consensus };
        for (const r of res) {
          if (r.error) continue;
          c[r.symbol] = { ...c[r.symbol], symbol: r.symbol, name: c[r.symbol]?.name || r.name, rating: ratingOf(r.key) ?? c[r.symbol]?.rating ?? null, mean: r.mean ?? c[r.symbol]?.mean ?? null,
            analysts: r.analysts ?? null, target: r.target ?? null, marketCap: r.marketCap ?? c[r.symbol]?.marketCap ?? null, fetched: now, targetFetched: now };
        }
        this.consensus = c;
        if (res.every((r) => r.error)) break;
      }
      for (const s of stale) if (!this.consensus[s]) this.consensus[s] = { symbol: s, fetched: now, error: 'non disponibile' };
      const keep = Object.fromEntries(Object.entries(this.consensus).filter(([, v]) => !v.error));
      await app.saveSetting('mk_consensus', JSON.stringify(keep));
    } catch (e) { console.warn('consenso non disponibile', e); }
    finally { this.consensusBusy = false; }
  }

  async loadNews(force = false) {
    if (!force && Date.now() - this.newsAt < 10 * 60_000 && this.news.length) return;
    this.newsBusy = true;
    try {
      const extra = (() => { try { return JSON.parse(app.settings.news_extra || '[]') as { name: string; url: string }[]; } catch { return []; } })();
      const feeds = [...FEEDS, ...extra.map((x, i) => ({ id: 'x' + i, name: x.name, lang: '', url: x.url }))];
      const off = new Set((app.settings.news_off || '').split(',').filter(Boolean));
      const active = feeds.filter((f) => !off.has(f.id));
      if (!isLive()) { this.news = demoNews(); this.newsAt = Date.now(); return; }
      const res = await feedBodies(active.map((f) => f.url)).catch((e) => active.map((f): FeedRes => ({ url: f.url, error: String((e as Error)?.message || e) })));
      const items: NewsItem[] = [], errors: Record<string, string> = {};
      for (const r of res) {
        const f = active.find((x) => x.url === r.url);
        if (!f) continue;
        if (r.error || !r.body) { errors[f.id] = r.error || 'vuoto'; continue; }
        try { items.push(...parseFeed(r.body, f)); } catch (e) { errors[f.id] = String(e); }
      }
      const seen = new Set<string>();
      this.news = items.filter((x) => { const k = x.title.toLowerCase().slice(0, 80); if (seen.has(k)) return false; seen.add(k); return true; })
        .sort((a, b) => b.date - a.date).slice(0, 400);
      this.feedErrors = errors;
      this.newsAt = Date.now();
    } finally { this.newsBusy = false; }
  }

  mentions(symbol: string): number {
    const st = stockBySymbol.get(symbol);
    const words = [(st?.name ?? this.watchlist.find((w) => w.symbol === symbol)?.name ?? '').split(/[\s&.,]+/)[0], ...(ALIASES[symbol] || [])].filter((w): w is string => !!w && w.length >= 3);
    if (symbol.length >= 3 && !/^(ON|ALL|NOW|LOW|MA|V|C|F|O|T|BA|GE|DE|MS)$/.test(symbol)) words.push(symbol);
    if (!words.length) return 0;
    const re = new RegExp(`\\b(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'i');
    const since = Date.now() - 2 * DAY;
    return this.news.filter((n) => n.date > since && re.test(n.title)).length;
  }
}

const ALIASES: Record<string, string[]> = { GOOGL: ['Google', 'Alphabet'], META: ['Meta', 'Facebook'], 'BRK-B': ['Berkshire', 'Buffett'], JPM: ['JPMorgan'], XYZ: ['Block'], TSM: ['TSMC'], LLY: ['Lilly'], WMT: ['Walmart'], KO: ['Coca-Cola'] };

function text(el: Element | null | undefined) { return (el?.textContent || '').trim(); }
function strip(html: string) {
  const d = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  return (d.body.textContent || '').replace(/\s+/g, ' ').trim();
}

export function parseFeed(xml: string, f: { id: string; name: string; lang: string }): NewsItem[] {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  if (doc.querySelector('parsererror')) throw new Error('feed non valido');
  const nodes = [...doc.querySelectorAll('item'), ...doc.querySelectorAll('entry')];
  return nodes.slice(0, 60).map((n) => {
    let title = strip(text(n.querySelector('title')));
    const src = text(n.querySelector('source'));
    if (src && title.endsWith(' - ' + src)) title = title.slice(0, -(src.length + 3));
    const linkEl = n.querySelector('link');
    const link = linkEl?.getAttribute('href') || text(linkEl);
    const when = text(n.querySelector('pubDate')) || text(n.querySelector('published')) || text(n.querySelector('updated')) || text(n.getElementsByTagName('dc:date')[0]);
    const desc = strip(text(n.querySelector('description')) || text(n.querySelector('summary')) || text(n.querySelector('content')));
    const date = Date.parse(when) || Date.now();
    return { id: f.id + ':' + (link || title), title, link, source: src && f.id === 'reuters' ? 'Reuters' : f.name, sourceId: f.id, lang: f.lang, date, summary: desc.length > 240 ? desc.slice(0, 237) + '…' : desc };
  }).filter((x) => x.title && /^https:\/\//.test(x.link));
}

function demoNews(): NewsItem[] {
  const now = Date.now();
  const t = ['Esempio: i titoli dei semiconduttori guidano il rialzo di Wall Street', 'Esempio: il petrolio sale dopo i dati sulle scorte', 'Esempio: la BCE lascia i tassi invariati', 'Esempio: Apple presenta i risultati trimestrali', 'Esempio: l’oro tocca un nuovo massimo', 'Esempio: Nvidia e Microsoft spingono il Nasdaq'];
  return t.map((title, i) => ({ id: 'demo' + i, title, link: 'https://example.com/', source: 'Anteprima', sourceId: 'demo', lang: 'it', date: now - i * 47 * 60_000, summary: 'Notizia di esempio: nell’app installata qui compaiono gli articoli delle principali testate finanziarie.' }));
}

export const markets = new Markets();
