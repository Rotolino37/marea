import MiniSearch from 'minisearch';
import { norm } from '../../core/parse';
import { i18n, tk, type Lang } from '../../i18n/index.svelte';
import type { LiveKey } from '../facts';

export type Section = 'start' | 'securities' | 'portfolio' | 'analysis' | 'plan' | 'market' | 'assistant' | 'data' | 'settings' | 'server' | 'finance' | 'trouble';
export interface Entry { id: string; section: Section; open?: string; live?: LiveKey; see?: string[]; server?: boolean; desktop?: boolean }
export interface Article extends Entry { title: string; body: string; words: string }

export const SECTION: Record<Section, string> = {
  start: tk('Primi passi'), securities: tk('Titoli e prezzi'), portfolio: tk('Portafoglio'), analysis: tk('Analisi'), plan: tk('Pianificazione'), market: tk('Mercati e notizie'),
  assistant: tk('Assistente'), data: tk('Dati e sicurezza'), settings: tk('Impostazioni'), server: tk('Server'), finance: tk('Concetti'), trouble: tk('Problemi'),
};

export const ENTRIES: Entry[] = [
  { id: 'overview', section: 'start', open: 'overview', live: 'summary', see: ['import', 'recognition'] },
  { id: 'import', section: 'start', open: 'import', see: ['columns', 'types', 'duplicates'] },
  { id: 'columns', section: 'start', open: 'import', see: ['import', 'banks'] },
  { id: 'types', section: 'start', open: 'import', see: ['movements', 'columns'] },
  { id: 'duplicates', section: 'start', open: 'import', see: ['import', 'movements'] },
  { id: 'cash', section: 'start', open: 'import', live: 'quality', see: ['import', 'gain-wrong'] },
  { id: 'banks', section: 'start', open: 'import', see: ['columns'] },
  { id: 'manual', section: 'start', open: 'movements', see: ['import', 'movements'] },
  { id: 'recognition', section: 'securities', open: 'instruments', see: ['fix-security', 'exchange'] },
  { id: 'fix-security', section: 'securities', open: 'instruments', see: ['recognition', 'missing'] },
  { id: 'exchange', section: 'securities', open: 'instruments', see: ['sources', 'currency-fund'] },
  { id: 'sources', section: 'securities', open: 'instruments', see: ['manual-price', 'no-prices'] },
  { id: 'manual-price', section: 'securities', open: 'instruments', see: ['sources'] },
  { id: 'ter', section: 'securities', open: 'instruments', live: 'costs', see: ['costs'] },
  { id: 'splits', section: 'securities', see: ['gain-wrong'] },
  { id: 'quality', section: 'securities', open: 'instruments', live: 'quality', see: ['fix-security', 'cash'] },
  { id: 'value', section: 'portfolio', open: 'overview', live: 'summary', see: ['returns', 'breakdown'] },
  { id: 'chart', section: 'portfolio', open: 'overview', see: ['value', 'layout'] },
  { id: 'positions', section: 'portfolio', open: 'overview', live: 'positions', see: ['page', 'value'] },
  { id: 'page', section: 'portfolio', open: 'overview', see: ['positions', 'currency-fund'] },
  { id: 'returns', section: 'portfolio', open: 'overview', live: 'returns', see: ['benchmark', 'twr'] },
  { id: 'benchmark', section: 'portfolio', open: 'overview', see: ['returns'] },
  { id: 'breakdown', section: 'portfolio', open: 'overview', live: 'summary', see: ['value', 'taxes'] },
  { id: 'layout', section: 'portfolio', open: 'overview', see: ['menu'] },
  { id: 'accounts', section: 'portfolio', open: 'overview', see: ['import'] },
  { id: 'movements', section: 'portfolio', open: 'movements', see: ['types', 'duplicates'] },
  { id: 'costs', section: 'analysis', open: 'analysis/costs', live: 'costs', see: ['ter'] },
  { id: 'risk', section: 'analysis', open: 'analysis/risk', live: 'risk', see: ['volatility', 'exposure'] },
  { id: 'sell', section: 'analysis', open: 'analysis/sell', live: 'tax', see: ['taxes', 'losses'] },
  { id: 'rebalance', section: 'analysis', open: 'analysis/rebalance', see: ['invest', 'sell'] },
  { id: 'exposure', section: 'analysis', open: 'analysis/exposure', live: 'exposure', see: ['risk'] },
  { id: 'dividends', section: 'analysis', open: 'analysis/dividends', live: 'dividends', see: ['taxes'] },
  { id: 'losses', section: 'analysis', open: 'overview', live: 'tax', see: ['taxes', 'sell'] },
  { id: 'report', section: 'analysis', open: 'report', see: ['privacy'] },
  { id: 'invest', section: 'plan', open: 'overview', see: ['rebalance', 'pac'] },
  { id: 'fire', section: 'plan', open: 'plan', see: ['pac', 'goal'] },
  { id: 'pac', section: 'plan', open: 'plan', see: ['goal', 'fire'] },
  { id: 'goal', section: 'plan', open: 'plan', see: ['pac'] },
  { id: 'markets', section: 'market', open: 'markets', see: ['watchlist', 'consensus'] },
  { id: 'consensus', section: 'market', open: 'markets', see: ['markets', 'forecast'] },
  { id: 'watchlist', section: 'market', open: 'watchlist', see: ['alerts'] },
  { id: 'alerts', section: 'market', open: 'settings', see: ['watchlist'], desktop: true },
  { id: 'news', section: 'market', open: 'news', live: 'news', see: ['news-rank', 'translate'] },
  { id: 'news-rank', section: 'market', open: 'news', live: 'news', see: ['news', 'assistant'] },
  { id: 'translate', section: 'market', open: 'news', see: ['news'] },
  { id: 'assistant', section: 'assistant', open: 'settings', see: ['ai-key', 'ai-privacy', 'method'] },
  { id: 'ai-key', section: 'assistant', open: 'settings', see: ['ai-privacy', 'ai-local'] },
  { id: 'ai-local', section: 'assistant', open: 'settings', see: ['ai-key'] },
  { id: 'ai-privacy', section: 'assistant', open: 'settings', see: ['ai-key', 'where'] },
  { id: 'method', section: 'assistant', see: ['forecast', 'twr'] },
  { id: 'mcp', section: 'assistant', open: 'settings', see: ['ai-privacy'], desktop: true },
  { id: 'where', section: 'data', open: 'settings', see: ['backup', 'encrypt'] },
  { id: 'backup', section: 'data', open: 'settings', see: ['where'] },
  { id: 'encrypt', section: 'data', open: 'settings', see: ['recovery', 'totp'], desktop: true },
  { id: 'totp', section: 'data', open: 'settings', see: ['encrypt', 'recovery'] },
  { id: 'signin', section: 'data', open: 'settings', see: ['encrypt', 'lock'], desktop: true },
  { id: 'recovery', section: 'data', see: ['encrypt', 'backup'] },
  { id: 'lock', section: 'data', open: 'settings', see: ['privacy'] },
  { id: 'privacy', section: 'data', see: ['lock', 'report'] },
  { id: 'taxrate', section: 'settings', open: 'settings', see: ['taxes'] },
  { id: 'currency', section: 'settings', open: 'settings', see: ['currency-fund'] },
  { id: 'language', section: 'settings', open: 'settings', see: ['menu'] },
  { id: 'menu', section: 'settings', open: 'settings', see: ['layout', 'shortcuts'] },
  { id: 'shortcuts', section: 'settings', see: ['menu'] },
  { id: 'updates', section: 'settings', open: 'settings', see: ['backup'] },
  { id: 'install-server', section: 'server', see: ['phone', 'users'] },
  { id: 'users', section: 'server', see: ['install-server', 'totp'] },
  { id: 'phone', section: 'server', see: ['install-server'] },
  { id: 'weekly', section: 'server', open: 'settings', see: ['users'] },
  { id: 'taxes', section: 'finance', live: 'tax', see: ['losses', 'sell'] },
  { id: 'currency-fund', section: 'finance', see: ['exchange', 'currency'] },
  { id: 'twr', section: 'finance', live: 'returns', see: ['returns'] },
  { id: 'volatility', section: 'finance', live: 'risk', see: ['risk'] },
  { id: 'forecast', section: 'finance', live: 'forecast', see: ['method', 'volatility'] },
  { id: 'no-prices', section: 'trouble', open: 'instruments', live: 'quality', see: ['sources', 'manual-price'] },
  { id: 'gain-wrong', section: 'trouble', live: 'quality', see: ['cash', 'types'] },
  { id: 'missing', section: 'trouble', open: 'instruments', see: ['fix-security'] },
];

export type Text = Record<string, [title: string, body: string, words: string]>;
const LOAD: Record<Lang, () => Promise<{ default: Text }>> = { it: () => import('./it'), en: () => import('./en'), fr: () => import('./fr'), de: () => import('./de'), es: () => import('./es') };

const STOP = new Set(('il lo la i gli le un una uno di a da in con su per tra fra e o che chi cosa come dove quando quanto quale del dello della dei degli delle al allo alla ai agli alle nel nella sul sulla mi si ho ha sono posso devo puoi fare faccio vedo voglio mio mia miei mie '
  + 'the an of to on for with and or what which how where when do does can i my is are it this that me does see want '
  + 'le les des du de un une et ou que quoi comment ou quand est mon ma mes je peux dans sur pour avec '
  + 'der die das den dem ein eine und oder was wie wo wann ist mein meine ich kann im auf fur mit zu '
  + 'el los las unos una y que como donde cuando es mi mis yo puedo en para con del al').split(' '));

export interface Kb { articles: Article[]; byId: Map<string, Article>; find(q: string, limit?: number): { article: Article; score: number }[] }
const ready = new Map<Lang, Promise<Kb>>();

export function buildKb(text: Text): Kb {
  const articles = ENTRIES.filter((e) => text[e.id]).map((e) => ({ ...e, title: text[e.id][0], body: text[e.id][1], words: text[e.id][2] }));
  const index = new MiniSearch<Article>({
    fields: ['title', 'words', 'body'], idField: 'id', processTerm: (w) => { const n = norm(w); return !n || STOP.has(n) ? null : n; },
    searchOptions: { boost: { title: 3, words: 2.5 }, prefix: (w) => w.length > 3, fuzzy: (w) => (w.length > 4 ? 0.2 : false), combineWith: 'OR' },
  });
  index.addAll(articles);
  const byId = new Map(articles.map((a) => [a.id, a]));
  return { articles, byId, find: (q, limit = 6) => index.search(q).slice(0, limit).map((h) => ({ article: byId.get(String(h.id))!, score: h.score })) };
}

export function kb(lang: Lang = i18n.lang): Promise<Kb> {
  let p = ready.get(lang);
  if (!p) { p = LOAD[lang]().then((m) => buildKb(m.default)); ready.set(lang, p); }
  return p;
}
