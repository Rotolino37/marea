export type Slot = 'left' | 'right' | 'full';
export interface Widget { id: string; slot: Slot; hidden?: boolean }
export interface Layout { widgets: Widget[]; ratio: number; chartHeight?: 's' | 'm' | 'l' }
export interface Band { full?: string; left: string[]; right: string[] }

export function parseLayout(raw: string | undefined, def: Layout): Layout {
  let saved: Partial<Layout> = {};
  try { saved = raw ? JSON.parse(raw) : {}; } catch { saved = {}; }
  const known = new Set(def.widgets.map((w) => w.id));
  const seen = new Set<string>();
  const widgets: Widget[] = [];
  for (const w of saved.widgets || []) {
    if (!known.has(w.id) || seen.has(w.id)) continue;
    seen.add(w.id);
    widgets.push({ id: w.id, slot: (['left', 'right', 'full'] as Slot[]).includes(w.slot) ? w.slot : 'left', hidden: !!w.hidden });
  }
  for (const w of def.widgets) if (!seen.has(w.id)) widgets.push({ ...w });
  const ratio = typeof saved.ratio === 'number' && saved.ratio >= 0.25 && saved.ratio <= 0.75 ? saved.ratio : def.ratio;
  const chartHeight = saved.chartHeight && ['s', 'm', 'l'].includes(saved.chartHeight) ? saved.chartHeight : def.chartHeight;
  return { widgets, ratio, chartHeight };
}

export function bands(l: Layout): Band[] {
  const out: Band[] = [];
  let cur: Band = { left: [], right: [] };
  const flush = () => { if (cur.left.length || cur.right.length) out.push(cur); cur = { left: [], right: [] }; };
  for (const w of l.widgets) {
    if (w.hidden) continue;
    if (w.slot === 'full') { flush(); out.push({ full: w.id, left: [], right: [] }); }
    else cur[w.slot].push(w.id);
  }
  flush();
  return out;
}

export function move(l: Layout, id: string, dir: -1 | 1): Layout {
  const ws = [...l.widgets];
  const i = ws.findIndex((w) => w.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= ws.length) return l;
  [ws[i], ws[j]] = [ws[j], ws[i]];
  return { ...l, widgets: ws };
}
