import { classifyText, groupKey, isPendingStatus, ISIN_RX, kindFromType } from './classify';
import { adjacentCurrency, type Mapping } from './detect';
import { detectDecimal, detectMDY, norm, parseDate, parseNum, parseTime, type Cell, type DecimalStyle, type Grid } from './parse';
import type { ImportRow, Kind } from './types';

export interface BuildResult { rows: ImportRow[]; skipped: number; style: DecimalStyle; mdy: boolean }

const OUTFLOW: Kind[] = ['buy', 'withdrawal', 'fee', 'tax'];
const str = (v: Cell) => (v == null ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim());

export function buildRows(grid: Grid, hdr: number, headers: string[], map: Mapping, rules: Record<string, Kind> = {}): BuildResult {
  const body = grid.slice(hdr + 1);
  const col = (k: keyof Mapping) => (map[k] != null ? (map[k] as number) : null);
  const values = (k: keyof Mapping) => { const c = col(k); return c == null ? [] : body.map((r) => r?.[c]); };
  const mdy = detectMDY(values('date'));
  const style = detectDecimal([...values('amount'), ...values('credit'), ...values('debit'), ...values('price'), ...values('quantity')]);
  const curCol = col('currency') ?? adjacentCurrency(headers, grid, hdr, col('amount'));
  const amountVals = values('amount').map((v) => parseNum(v, style)).filter((v): v is number => v != null);
  const unsigned = amountVals.length > 0 && amountVals.every((v) => v >= 0);

  const rows: ImportRow[] = [];
  const clock = new Map<number, string>();
  let skipped = 0;
  body.forEach((r, bi) => {
    if (!r || r.every((c) => c == null || c === '')) return;
    const get = (k: keyof Mapping): Cell => { const c = col(k); return c == null ? null : r[c]; };
    const date = parseDate(get('date'), mdy);
    if (!date) { skipped++; return; }

    let amount: number | null = col('amount') != null ? parseNum(get('amount'), style) : null;
    if (amount == null && (col('credit') != null || col('debit') != null)) {
      const c = parseNum(get('credit'), style), d = parseNum(get('debit'), style);
      if (c != null || d != null) amount = (c || 0) - Math.abs(d || 0);
    }
    const qtyRaw = parseNum(get('quantity'), style);
    const price = parseNum(get('price'), style);
    const fee = parseNum(get('fee'), style);
    const tax = parseNum(get('tax'), style);
    if (amount == null && !(qtyRaw && price)) { skipped++; return; }

    const sideRaw = [str(get('side')), str(get('category'))].filter(Boolean).join(' ');
    const security = str(get('security'));
    let isin = str(get('isin')).toUpperCase() || null;
    const ticker = str(get('ticker')) || null;
    const exchange = str(get('exchange')) || null;
    let description = str(get('description'));
    const fullDescRaw = str(get('fulldesc'));
    const fullDesc = fullDescRaw && fullDescRaw !== description ? fullDescRaw : null;
    if (!isin) { const m = `${description} ${fullDesc || ''}`.match(ISIN_RX); if (m) isin = m[0]; }

    const typeKind = col('side') != null ? kindFromType(str(get('side'))) ?? kindFromType(str(get('category'))) : null;
    let kind: Kind, sure: boolean;
    let alias: string | null = security || null;
    let quantity: number | null = null;

    const hasSecurity = !!(security || isin || ticker);
    if (qtyRaw && hasSecurity && (typeKind == null || typeKind === 'buy' || typeKind === 'sell')) {
      kind = typeKind ?? (qtyRaw < 0 ? 'sell' : amount != null && amount > 0 ? 'sell' : 'buy');
      sure = typeKind != null || qtyRaw < 0 || (amount != null && !unsigned);
      quantity = Math.abs(qtyRaw);
      if (amount == null) amount = quantity * (price || 0) + (kind === 'buy' ? Math.abs(fee || 0) : -Math.abs(fee || 0));
    } else if (typeKind) {
      kind = typeKind; sure = true;
      if (qtyRaw && (kind === 'dividend')) quantity = null;
    } else {
      const c = classifyText(description, fullDesc || '', amount ?? 0, style);
      kind = c.kind; sure = c.sure;
      if (c.alias && !alias) alias = c.alias;
      if (c.quantity) quantity = c.quantity;
    }
    if (amount == null) amount = 0;
    if (unsigned && OUTFLOW.includes(kind)) amount = -Math.abs(amount);
    if (kind === 'sell' || kind === 'deposit' || kind === 'dividend' || kind === 'interest') {
      if (unsigned) amount = Math.abs(amount);
    }

    const group = groupKey(col('side') != null ? sideRaw : null, description || fullDesc || security);
    if (rules[group]) { kind = rules[group]; sure = true; }
    if ((kind === 'buy' || kind === 'sell')) {
      if (!alias) alias = isin || ticker || null;
      if (!quantity || !alias) sure = false;
    }
    if (!description) description = [sideRaw, security || isin || ticker].filter(Boolean).join(' ') || '(senza descrizione)';

    const time = parseTime(get('time')) ?? (typeof get('date') === 'string' ? parseTime(String(get('date')).replace(/^\S*?(?=[T\s])/, '')) : null);
    if (time) clock.set(hdr + 1 + bi, time);
    rows.push({
      i: hdr + 1 + bi, date, valueDate: parseDate(get('valuedate'), mdy), description, fullDesc,
      amount: Math.round(amount * 100) / 100,
      currency: (str(curCol != null ? r[curCol] : null) || 'EUR').toUpperCase().slice(0, 3),
      kind, sure, group, alias, isin, ticker, exchange, quantity,
      price: price ?? (quantity ? Math.abs(amount) / quantity : null),
      fee, tax, pending: isPendingStatus(get('status')),
    });
  });
  chronological(rows, clock);
  return { rows, skipped, style, mdy };
}

export function chronological(rows: ImportRow[], clock = new Map<number, string>()): ImportRow[] {
  let up = 0, down = 0;
  for (let k = 1; k < rows.length; k++) { if (rows[k].date > rows[k - 1].date) up++; else if (rows[k].date < rows[k - 1].date) down++; }
  const dir = down > up ? -1 : 1;
  return rows.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    const x = clock.get(a.i), y = clock.get(b.i);
    if (x && y && x !== y) return x < y ? -1 : 1;
    return (a.i - b.i) * dir;
  });
}

export interface RowGroup { key: string; label: string; kind: Kind; sure: boolean; count: number; total: number; sample: string }
export function groupRows(rows: ImportRow[]): RowGroup[] {
  const m = new Map<string, RowGroup>();
  for (const r of rows) {
    let g = m.get(r.group);
    if (!g) {
      const label = r.group.replace(/^(tipo|desc):/, '');
      g = { key: r.group, label, kind: r.kind, sure: r.sure, count: 0, total: 0, sample: r.description };
      m.set(r.group, g);
    }
    g.count++; g.total += r.amount;
    if (!r.sure) g.sure = false;
  }
  return [...m.values()].sort((a, b) => Number(a.sure) - Number(b.sure) || b.count - a.count);
}

export function fingerprintKey(accountId: number, r: Pick<ImportRow, 'date' | 'amount' | 'description' | 'fullDesc'>): string {
  const text = (r.fullDesc || r.description || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return `${accountId}|${r.date}|${r.amount.toFixed(2)}|${text}`;
}

export async function sha1(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function fingerprints(accountId: number, rows: ImportRow[]): Promise<string[]> {
  const seen = new Map<string, number>();
  const out: string[] = [];
  for (const r of rows) {
    const k = fingerprintKey(accountId, r);
    const n = (seen.get(k) || 0) + 1;
    seen.set(k, n);
    out.push(await sha1(`${k}#${n}`));
  }
  return out;
}

export { norm };
