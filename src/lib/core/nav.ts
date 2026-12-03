export const NAV_IDS = ['overview', 'markets', 'news', 'watchlist', 'movements', 'instruments', 'plan', 'analysis', 'report'] as const;
export type NavId = (typeof NAV_IDS)[number];
export interface NavPrefs { order: NavId[]; hidden: NavId[] }

export const NAV_DEFAULT: NavPrefs = { order: [...NAV_IDS], hidden: [] };

export function parseNav(raw: string | null | undefined): NavPrefs {
  let v: Partial<NavPrefs> = {};
  try { v = raw ? JSON.parse(raw) : {}; } catch { v = {}; }
  const known = (x: unknown): x is NavId => typeof x === 'string' && (NAV_IDS as readonly string[]).includes(x);
  const order = [...new Set((Array.isArray(v.order) ? v.order : []).filter(known))];
  const missing = NAV_IDS.filter((id) => !order.includes(id));
  const fresh = order.length >= NAV_IDS.length - 2;
  for (const id of missing) {
    const next = fresh ? NAV_IDS.slice(NAV_IDS.indexOf(id) + 1).find((x) => order.includes(x)) : undefined;
    if (next) order.splice(order.indexOf(next), 0, id); else order.push(id);
  }
  const hidden = [...new Set((Array.isArray(v.hidden) ? v.hidden : []).filter(known))].filter((id) => id !== 'overview');
  return { order, hidden };
}

export function moveNav(p: NavPrefs, id: NavId, dir: -1 | 1): NavPrefs {
  const order = [...p.order];
  const i = order.indexOf(id), j = i + dir;
  if (i < 0 || j < 0 || j >= order.length) return p;
  [order[i], order[j]] = [order[j], order[i]];
  return { ...p, order };
}

export function toggleNav(p: NavPrefs, id: NavId): NavPrefs {
  if (id === 'overview') return p;
  return { ...p, hidden: p.hidden.includes(id) ? p.hidden.filter((x) => x !== id) : [...p.hidden, id] };
}
