import { i18n, t } from '../i18n/index.svelte';
import { privacy } from './privacy.svelte';

const cache = new Map<string, Intl.NumberFormat>();
function nf(key: string, mk: () => Intl.NumberFormat) { let f = cache.get(key); if (!f) { f = mk(); cache.set(key, f); } return f; }
const loc = () => i18n.locale;
const MINUS = (s: string) => s.replace(/-/g, '−');

export function num(v: number | null | undefined, d = 2, sign = false): string {
  if (v == null || !Number.isFinite(v)) return '–';
  const f = nf(`n|${loc()}|${d}|${sign}`, () => new Intl.NumberFormat(loc(), { minimumFractionDigits: d, maximumFractionDigits: d, signDisplay: sign ? 'exceptZero' : 'auto' }));
  return MINUS(f.format(v));
}

/** Importo nella valuta indicata, nel formato della lingua scelta (1.234,56 € · €1,234.56 · 1 234,56 €). */
export function money(v: number | null | undefined, cur = 'EUR', d = 2, sign = false): string {
  if (v == null || !Number.isFinite(v)) return '–';
  if (cur === 'GBp' || cur === 'GBX') return num(v, d, sign) + ' p';
  let c = (cur || 'EUR').toUpperCase();
  if (!/^[A-Z]{3}$/.test(c)) c = 'EUR';
  const f = nf(`m|${loc()}|${c}|${d}|${sign}`, () => new Intl.NumberFormat(loc(), { style: 'currency', currency: c, currencyDisplay: 'narrowSymbol', minimumFractionDigits: d, maximumFractionDigits: d, signDisplay: sign ? 'exceptZero' : 'auto' }));
  if (privacy.on) return f.format(0).replace(/[+−-]/g, '').replace(/0(?:[.,]0+)?/, '••••');
  return MINUS(f.format(v));
}

export function pct(v: number | null | undefined, d = 2, sign = true): string {
  if (v == null || !Number.isFinite(v)) return '–';
  return num(v, d, sign) + (i18n.lang === 'fr' || i18n.lang === 'de' ? ' %' : '%');
}

export function qty(v: number | null | undefined): string {
  if (v == null) return '–';
  if (privacy.on) return '•••';
  return num(v, Math.abs(v % 1) > 1e-9 ? (Math.abs(v) < 10 ? 4 : 2) : 0);
}

export const tone = (v: number | null | undefined) => (v == null || Math.abs(v) < 0.005 ? 'flat' : v > 0 ? 'up' : 'down');

const dtf = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(loc(), { timeZone: 'UTC', ...o });
const utc = (d: string) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)));

export const monthShort = (m: number) => dtf({ month: 'short' }).format(new Date(Date.UTC(2020, m, 1))).replace('.', '');
export const dateIt = (d: string | null | undefined) => (d ? dtf({ day: '2-digit', month: '2-digit', year: 'numeric' }).format(utc(d)) : '');
export const dateLong = (d: string) => dtf({ day: 'numeric', month: 'short', year: 'numeric' }).format(utc(d));
export const timeIt = (epochS: number | null | undefined) =>
  epochS ? new Date(epochS * 1000).toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit' }) : '';
export const dateTimeIt = (epochS: number | null | undefined) =>
  epochS ? new Date(epochS * 1000).toLocaleString(loc(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
export const localeName = () => loc();

/** Numero compatto per gli assi: 12.500 → 12,5k */
export function compact(v: number): string {
  if (privacy.on) return '•••';
  const a = Math.abs(v);
  if (a >= 1e6) return num(v / 1e6, a >= 1e7 ? 0 : 1) + ' M';
  if (a >= 1e4) return num(v / 1e3, a >= 1e5 ? 0 : 1) + 'k';
  return num(v, a < 10 ? 2 : a < 100 ? 1 : 0);
}

/** Capitalizzazione: 1,2 Bln / 845,3 Mld (in italiano), 1.2 T / 845.3 B (in inglese). */
export function bigMoney(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '–';
  if (privacy.on) return '•••';
  const a = Math.abs(v);
  if (a >= 1e12) return num(v / 1e12, 2) + ' ' + t('Bln');
  if (a >= 1e9) return num(v / 1e9, 1) + ' ' + t('Mld');
  return num(v / 1e6, 0) + ' ' + t('Mln');
}
