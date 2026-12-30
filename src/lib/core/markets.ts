import type { MarketState } from './types';
import { i18n, t, tk } from '../i18n/index.svelte';

export interface Exchange {
  id: string; name: string; short: string; suffix: string; tz: string;
  open: string; close: string; holidays: (y: number) => string[]; codes: string[];
}

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

export function easter(y: number): [number, number] {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  return [Math.floor((h + l - 7 * m + 114) / 31), ((h + l - 7 * m + 114) % 31) + 1];
}
const shift = (y: number, m: number, d: number, days: number) => {
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
};
const goodFriday = (y: number) => { const [m, d] = easter(y); return shift(y, m, d, -2); };
const easterMonday = (y: number) => { const [m, d] = easter(y); return shift(y, m, d, 1); };
const nth = (y: number, m: number, wd: number, n: number) => {
  if (n > 0) { const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); return iso(y, m, 1 + ((wd - first + 7) % 7) + (n - 1) * 7); }
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate(); const last = new Date(Date.UTC(y, m - 1, lastDay)).getUTCDay();
  return iso(y, m, lastDay - ((last - wd + 7) % 7));
};
const observed = (y: number, m: number, d: number) => {
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return wd === 6 ? shift(y, m, d, -1) : wd === 0 ? shift(y, m, d, 1) : iso(y, m, d);
};

const substitute = (y: number, days: [number, number][]) => {
  const out: string[] = [];
  for (const [m, d] of days) {
    let day = iso(y, m, d);
    while ([0, 6].includes(new Date(day + 'T00:00:00Z').getUTCDay()) || out.includes(day)) day = shift(+day.slice(0, 4), +day.slice(5, 7), +day.slice(8, 10), 1);
    out.push(day);
  }
  return out;
};

const euroCore = (y: number) => [iso(y, 1, 1), goodFriday(y), easterMonday(y), iso(y, 5, 1), iso(y, 12, 24), iso(y, 12, 25), iso(y, 12, 26), iso(y, 12, 31)];

export const EXCHANGES: Exchange[] = [
  { id: 'MIL', name: 'Borsa Italiana', short: tk('Milano'), suffix: '.MI', tz: 'Europe/Rome', open: '09:00', close: '17:30', codes: ['MIL', 'XMIL', 'ETFP', 'MTAA', 'MTA', 'ETFPLUS', 'BIT', 'BORSA ITALIANA', 'MILAN', 'MILANO'], holidays: (y) => [...euroCore(y), iso(y, 8, 15)] },
  { id: 'XETRA', name: 'Xetra', short: tk('Xetra'), suffix: '.DE', tz: 'Europe/Berlin', open: '09:00', close: '17:30', codes: ['XET', 'XETR', 'XETRA', 'GER', 'ETR'], holidays: euroCore },
  { id: 'FRA', name: 'Börse Frankfurt', short: tk('Francoforte'), suffix: '.F', tz: 'Europe/Berlin', open: '08:00', close: '22:00', codes: ['FRA', 'XFRA', 'FRANKFURT'], holidays: euroCore },
  { id: 'TDG', name: 'Tradegate', short: tk('Tradegate'), suffix: '.DE', tz: 'Europe/Berlin', open: '07:30', close: '22:00', codes: ['TDG', 'TGAT', 'TRADEGATE'], holidays: euroCore },
  { id: 'LSE', name: 'London Stock Exchange', short: tk('Londra'), suffix: '.L', tz: 'Europe/London', open: '08:00', close: '16:30', codes: ['LSE', 'XLON', 'LON', 'LONDON'], holidays: (y) => [...substitute(y, [[1, 1]]), goodFriday(y), easterMonday(y), nth(y, 5, 1, 1), nth(y, 5, 1, -1), nth(y, 8, 1, -1), ...substitute(y, [[12, 25], [12, 26]])] },
  { id: 'EPA', name: tk('Euronext Parigi'), short: tk('Parigi'), suffix: '.PA', tz: 'Europe/Paris', open: '09:00', close: '17:30', codes: ['EPA', 'XPAR', 'PAR', 'PARIS'], holidays: (y) => [iso(y, 1, 1), goodFriday(y), easterMonday(y), iso(y, 5, 1), iso(y, 12, 25), iso(y, 12, 26)] },
  { id: 'EAM', name: 'Euronext Amsterdam', short: tk('Amsterdam'), suffix: '.AS', tz: 'Europe/Amsterdam', open: '09:00', close: '17:30', codes: ['EAM', 'XAMS', 'AMS', 'AMSTERDAM'], holidays: (y) => [iso(y, 1, 1), goodFriday(y), easterMonday(y), iso(y, 5, 1), iso(y, 12, 25), iso(y, 12, 26)] },
  { id: 'EBR', name: tk('Euronext Bruxelles'), short: tk('Bruxelles'), suffix: '.BR', tz: 'Europe/Brussels', open: '09:00', close: '17:30', codes: ['EBR', 'XBRU', 'BRU'], holidays: (y) => [iso(y, 1, 1), goodFriday(y), easterMonday(y), iso(y, 5, 1), iso(y, 12, 25), iso(y, 12, 26)] },
  { id: 'SWX', name: 'SIX Swiss Exchange', short: tk('Zurigo'), suffix: '.SW', tz: 'Europe/Zurich', open: '09:00', close: '17:30', codes: ['SWX', 'XSWX', 'SIX', 'VTX', 'ZURICH'], holidays: (y) => [iso(y, 1, 1), iso(y, 1, 2), goodFriday(y), easterMonday(y), iso(y, 5, 1), iso(y, 8, 1), iso(y, 12, 24), iso(y, 12, 25), iso(y, 12, 26), iso(y, 12, 31)] },
  { id: 'MAD', name: 'Bolsa de Madrid', short: tk('Madrid'), suffix: '.MC', tz: 'Europe/Madrid', open: '09:00', close: '17:30', codes: ['MAD', 'XMAD', 'BME'], holidays: (y) => [iso(y, 1, 1), goodFriday(y), easterMonday(y), iso(y, 5, 1), iso(y, 12, 24), iso(y, 12, 25), iso(y, 12, 26), iso(y, 12, 31)] },
  { id: 'US', name: 'NYSE / Nasdaq', short: tk('USA'), suffix: '', tz: 'America/New_York', open: '09:30', close: '16:00', codes: ['NSY', 'NDQ', 'NYSE', 'NASDAQ', 'XNYS', 'XNAS', 'ARCX', 'BATS', 'NMS', 'NYQ', 'NGM', 'PCX'], holidays: (y) => [observed(y, 1, 1), nth(y, 1, 1, 3), nth(y, 2, 1, 3), goodFriday(y), nth(y, 5, 1, -1), observed(y, 6, 19), observed(y, 7, 4), nth(y, 9, 1, 1), nth(y, 11, 4, 4), observed(y, 12, 25)] },
];

export function exchangeOfSymbol(symbol: string): Exchange | null {
  if (/=X$|-USD$|^\^/.test(symbol)) return null;
  const dot = symbol.lastIndexOf('.');
  const suf = dot > 0 ? symbol.slice(dot) : '';
  if (suf === '.DE') return EXCHANGES.find((e) => e.id === 'XETRA')!;
  return EXCHANGES.find((e) => e.suffix === suf) || null;
}

export function exchangeByCode(code: string | null | undefined): Exchange | null {
  if (!code) return null;
  const c = code.trim().toUpperCase();
  return EXCHANGES.find((e) => e.codes.includes(c) || e.id === c || e.name.toUpperCase() === c) || null;
}

function localParts(now: Date, tz: string) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false });
  const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour === '24' ? '00' : p.hour}:${p.minute}`, wd: p.weekday as string };
}

export interface SessionInfo { state: MarketState; label: string; detail: string; progress: number | null }

const isTrading = (ex: Exchange, d: string) => ![0, 6].includes(new Date(d + 'T00:00:00Z').getUTCDay()) && !ex.holidays(+d.slice(0, 4)).includes(d);
export function nextTradingDay(ex: Exchange, after: string): string {
  let d = after;
  for (let k = 0; k < 15; k++) { d = shift(+d.slice(0, 4), +d.slice(5, 7), +d.slice(8, 10), 1); if (isTrading(ex, d)) return d; }
  return d;
}
const minutes = (h: string) => +h.slice(0, 2) * 60 + +h.slice(3, 5);

export function sessionState(ex: Exchange | null, now = new Date()): SessionInfo {
  if (!ex) return { state: 'unknown', label: t('Orari non disponibili'), detail: '', progress: null };
  const { date, time, wd } = localParts(now, ex.tz);
  const y = +date.slice(0, 4);
  const city = t(ex.short);
  const reopen = () => {
    const d = nextTradingDay(ex, date);
    const day = d === shift(y, +date.slice(5, 7), +date.slice(8, 10), 1) ? t('domani') : new Intl.DateTimeFormat(i18n.locale, { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(d + 'T00:00:00Z'));
    return t('riapre {d} alle {h}', { d: day, h: ex.open });
  };
  if (wd === 'Sat' || wd === 'Sun') return { state: 'closed', label: t('Mercato chiuso'), detail: reopen(), progress: null };
  if (ex.holidays(y).includes(date)) return { state: 'holiday', label: t('Mercato chiuso'), detail: `${t('Giorno festivo per {x}', { x: t(ex.name) })} · ${reopen()}`, progress: null };
  if (time < ex.open) return { state: 'pre', label: t('Apre alle {h}', { h: ex.open }), detail: t('Orari {a}–{b}, ora di {c}', { a: ex.open, b: ex.close, c: city }), progress: 0 };
  if (time >= ex.close) return { state: 'post', label: t('Mercato chiuso'), detail: reopen(), progress: null };
  return { state: 'open', label: t('Mercato aperto'), detail: t('Chiude alle {h}, ora di {c}', { h: ex.close, c: city }),
    progress: (minutes(time) - minutes(ex.open)) / (minutes(ex.close) - minutes(ex.open)) };
}
