// Parsing di valori grezzi provenienti da Excel/CSV di banche diverse.

export type Cell = string | number | boolean | Date | null | undefined;
export type Grid = Cell[][];
export type DecimalStyle = 'comma' | 'dot';

const pad = (n: number) => String(n).padStart(2, '0');

/** Minuscole, senza accenti, solo lettere/numeri separati da spazio. */
export function norm(s: unknown): string {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function ymd(d: Date): string {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/**
 * Numero da stringa in formato italiano/europeo ("1.234,56"), anglosassone ("1,234.56"),
 * svizzero ("1'234.56"), con segno finale ("12,30-"), parentesi o valuta.
 */
export function parseNum(v: Cell, style: DecimalStyle = 'comma'): number | null {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'boolean' || v instanceof Date) return null;
  let s = String(v).trim();
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (/-\s*$/.test(s)) { neg = true; s = s.replace(/-\s*$/, ''); }
  s = s.replace(/[€$£\s  ]|EUR|USD|GBP|CHF|GBX/gi, '');
  if (s.startsWith('−')) s = '-' + s.slice(1);
  if (s.startsWith('+')) s = s.slice(1);
  if (s.startsWith('-')) { neg = !neg; s = s.slice(1); }
  if (!/^[\d.,'’]+$/.test(s)) return null;
  s = s.replace(/['’]/g, '');
  const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
  if (lc >= 0 && ld >= 0) {
    s = lc > ld ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (lc >= 0) {
    const thousandsOnly = /^\d{1,3}(,\d{3})+$/.test(s);
    s = style === 'dot' && thousandsOnly ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
  } else if (ld >= 0) {
    const thousandsOnly = /^\d{1,3}(\.\d{3})+$/.test(s);
    if (style === 'comma' && thousandsOnly) s = s.replace(/\./g, '');
  }
  const n = parseFloat(s);
  if (!Number.isFinite(n)) return null;
  return neg ? -n : n;
}

/** Data in formato ISO (YYYY-MM-DD). Accetta Date, seriali Excel, ISO, gg/mm/aaaa, mm/dd/yyyy (se mdy). */
export function parseDate(v: Cell, mdy = false): string | null {
  if (v == null || v === '') return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : ymd(v);
  if (typeof v === 'number') {
    if (v > 20000 && v < 80000) return ymd(new Date(Math.round((v - 25569) * 864e5)));
    return null;
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) {
    let y = m[3];
    if (y.length === 2) y = (+y > 69 ? '19' : '20') + y;
    const a = +m[1], b = +m[2];
    return mdy ? valid(+y, a, b) : valid(+y, b, a);
  }
  // "30 Nov 2025", "30. November 2025"
  m = s.match(/^(\d{1,2})\.?\s+([A-Za-zÀ-ÿ]{3,})\.?\s+(\d{2,4})/);
  if (m) {
    const mo = monthIndex(m[2]);
    if (mo) {
      let y = m[3];
      if (y.length === 2) y = '20' + y;
      return valid(+y, mo, +m[1]);
    }
  }
  return null;
}

const MONTHS: Record<string, number> = {
  gen: 1, jan: 1, ene: 1, janv: 1, feb: 2, fev: 2, fevr: 2, mar: 3, mrz: 3, maerz: 3, apr: 4, avr: 4, abr: 4,
  mag: 5, may: 5, mai: 5, giu: 6, jun: 6, juin: 6, lug: 7, jul: 7, juil: 7, ago: 8, aug: 8, aou: 8, set: 9,
  sep: 9, sept: 9, ott: 10, oct: 10, okt: 10, out: 10, nov: 11, dic: 12, dec: 12, dez: 12, dici: 12,
};
function monthIndex(name: string): number | null {
  const n = norm(name);
  for (const len of [5, 4, 3]) {
    const k = n.slice(0, len);
    if (MONTHS[k]) return MONTHS[k];
  }
  return null;
}

function valid(y: number, mo: number, d: number): string | null {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1970 || y > 2100) return null;
  return `${y}-${pad(mo)}-${pad(d)}`;
}

/** Le date "a/b/aaaa" sono in formato mese/giorno? Lo deduce dai valori > 12. */
export function detectMDY(values: Cell[]): boolean {
  let a = 0, b = 0;
  for (const v of values) {
    if (typeof v !== 'string') continue;
    const m = v.match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/);
    if (m) { if (+m[1] > 12) a++; if (+m[2] > 12) b++; }
  }
  return b > a;
}

/** Separatore decimale prevalente fra i valori testuali. */
export function detectDecimal(values: Cell[]): DecimalStyle {
  let comma = 0, dot = 0;
  for (const v of values) {
    if (typeof v !== 'string') continue;
    const t = v.trim();
    if (/,\d{1,6}\s*[-€$]?$/.test(t) && !/\.\d{1,6}$/.test(t)) comma++;
    if (/\.\d{1,6}\s*[-€$]?$/.test(t) && !/,\d{1,2}$/.test(t)) {
      if (/^\d{1,3}(\.\d{3})+$/.test(t)) continue;
      dot++;
    }
  }
  return dot > comma ? 'dot' : 'comma';
}

/** CSV con rilevamento del separatore (; , tab |) e virgolette RFC 4180. */
export function parseCSV(text: string): Grid {
  text = text.replace(/^﻿/, '');
  const sample = text.split(/\r?\n/).slice(0, 60).filter((l) => l.trim());
  let best = ';', bestScore = -1;
  for (const d of [';', ',', '\t', '|']) {
    const counts = sample.map((l) => splitLine(l, d).length - 1).filter((c) => c > 0);
    if (!counts.length) continue;
    const freq = new Map<number, number>();
    counts.forEach((c) => freq.set(c, (freq.get(c) || 0) + 1));
    const [cols, times] = [...freq.entries()].sort((a, b) => b[1] - a[1])[0];
    const score = times * cols;
    if (score > bestScore) { bestScore = score; best = d; }
  }
  const out: Grid = [];
  let row: Cell[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"' && cell === '') q = true;
    else if (c === best) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x !== '')) out.push(row.map(clean));
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x !== '')) out.push(row.map(clean));
  return out;
}
function clean(x: Cell): Cell {
  if (typeof x !== 'string') return x;
  const t = x.trim();
  return t === '' ? null : t;
}
function splitLine(l: string, d: string): string[] {
  const out: string[] = [];
  let q = false, cur = '';
  for (const c of l) {
    if (c === '"') q = !q;
    else if (c === d && !q) { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

/** Tabelle HTML salvate con estensione .xls (formato usato da diverse banche italiane). */
export function parseHTMLTable(html: string): Grid {
  const out: Grid = [];
  const rows = html.split(/<tr[\s>]/i).slice(1);
  for (const r of rows) {
    const cells = r.split(/<t[dh][\s>]/i).slice(1).map((c) =>
      clean(decode(c.replace(/<\/t[dh]>[\s\S]*$/i, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '))),
    );
    if (cells.some((c) => c != null)) out.push(cells);
  }
  return out;
}
function decode(s: string): string {
  return s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&euro;/g, '€')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
}
