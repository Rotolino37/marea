import { parseNum, type Grid } from './parse';

export interface StatementInfo { closing: number | null; from: string | null; to: string | null }

const CLOSING = /(saldo\s+(?:finale|contabile\s+finale|di\s+chiusura|al\s+\d)|closing\s+balance|ending\s+balance|endsaldo|schlusssaldo|saldo\s+final|solde\s+final|solde\s+de\s+cl[oô]ture)[^:\d-]*:?\s*(-?[\d.,'’ ]+\d)?/i;
const PERIOD = /(?:periodo\s+)?dal:?\s*(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})\s*al:?\s*(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})/i;

function iso(d: string): string | null {
  const m = d.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (!m) return null;
  const y = m[3].length === 2 ? '20' + m[3] : m[3];
  return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

export function statementInfo(grid: Grid, hdr: number): StatementInfo {
  const out: StatementInfo = { closing: null, from: null, to: null };
  for (const row of grid.slice(0, Math.max(0, hdr))) {
    const cells = row.map((c) => (c == null ? '' : typeof c === 'number' ? String(c) : String(c).trim()));
    for (let j = 0; j < cells.length; j++) {
      const s = cells[j];
      if (!s) continue;
      if (out.closing == null) {
        const m = s.match(CLOSING);
        if (m) {
          const v = m[2] ? parseNum(m[2].replace(/\s/g, '')) : null;
          const next = v ?? (typeof row[j + 1] === 'number' ? (row[j + 1] as number) : parseNum(cells[j + 1] ?? ''));
          if (next != null) out.closing = next;
        }
      }
      if (!out.from) {
        const p = s.match(PERIOD);
        if (p) { out.from = iso(p[1]); out.to = iso(p[2]); }
      }
    }
  }
  return out;
}
