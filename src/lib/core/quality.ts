import { terOf } from './costs';
import type { PortfolioResult } from './engine';
import { validIsin } from './evidence';

export type IssueKey = 'unlinked' | 'price' | 'stale' | 'ter' | 'isin' | 'trades' | 'cash' | 'oversold';
export interface Issue { key: IssueKey; names: string[]; route: 'instruments' | 'movements' | 'import'; weight: number }

const SETTLE_DAYS = 5;

export function checkData(r: PortfolioResult): Issue[] {
  const out: Issue[] = [];
  const add = (key: IssueKey, route: Issue['route'], names: string[], weight = 0) => { if (names.length) out.push({ key, route, names, weight }); };
  const pick = (f: (p: PortfolioResult['positions'][number]) => boolean): [string[], number] => { const l = r.positions.filter(f); return [l.map((p) => p.symbol || p.name), l.reduce((s, p) => s + p.weight, 0)]; };
  const fund = (type: string | null | undefined) => !/azion|equity|stock/i.test(type || '');
  add('unlinked', 'instruments', ...pick((p) => p.priceState === 'unmapped'));
  add('price', 'instruments', ...pick((p) => p.priceState === 'missing'));
  add('stale', 'instruments', ...pick((p) => p.priceState === 'stale'));
  add('ter', 'instruments', ...pick((p) => !!p.inst && fund(p.inst.type) && terOf(p.inst) == null));
  add('isin', 'instruments', ...pick((p) => !!p.inst && !validIsin(p.inst.isin)));
  add('trades', 'movements', r.txs.filter((t) => (t.kind === 'buy' || t.kind === 'sell') && !(t.quantity && t.quantity > 0 && t.alias)).map((t) => t.date));
  const sold = [...r.positions, ...r.closed].filter((p) => p.oversold).map((p) => p.symbol || p.name);
  add('oversold', 'import', sold);
  if (r.hasCashFlows) {
    let cash = 0, since = '';
    const days = new Map<string, number>();
    for (const t of r.txs) { cash += t.amount; days.set(t.date, cash); }
    const list = [...days, [new Date().toISOString().slice(0, 10), cash] as [string, number]];
    for (const [d, v] of list) {
      if (since && (Date.parse(d) - Date.parse(since)) / 864e5 > SETTLE_DAYS) break;
      since = v < -5 ? since || d : '';
    }
    if (since) add('cash', 'import', [since]);
  }
  return out;
}
