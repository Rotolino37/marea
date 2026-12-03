import { parseProfile, type FundProfile } from '../core/lookthrough';
import type { DivEvent } from '../core/dividends';
import { justetfPage } from './recognize';
import { chart } from './yahoo';
import { demoMode } from './service';

interface Stored { at: number; p: FundProfile | null }
const MONTH = 30 * 864e5;

export async function fundProfiles(isins: string[], stored: Record<string, Stored>, save: (v: Record<string, Stored>) => void, onProgress?: (done: number) => void): Promise<Record<string, FundProfile | null>> {
  const out: Record<string, FundProfile | null> = {};
  const next = { ...stored };
  let done = 0, changed = false;
  for (const isin of isins) {
    const s = stored[isin];
    if (s && Date.now() - s.at < MONTH) out[isin] = s.p;
    else if (demoMode()) out[isin] = null;
    else {
      try { const p = parseProfile(await justetfPage(isin)); out[isin] = p; next[isin] = { at: Date.now(), p }; changed = true; }
      catch { out[isin] = s?.p ?? null; }
    }
    onProgress?.(++done);
  }
  if (changed) save(next);
  return out;
}

const divCache = new Map<string, Promise<DivEvent[]>>();
export function dividendEvents(symbol: string): Promise<DivEvent[]> {
  let p = divCache.get(symbol);
  if (!p) {
    p = demoMode() ? Promise.resolve([]) : chart(symbol, '5y', '1mo').then((r) => r.dividends).catch(() => []);
    divCache.set(symbol, p);
  }
  return p;
}
