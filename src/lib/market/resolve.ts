import type { Hist, Listing } from '../core/identify';
import { EXCHANGES, exchangeOfSymbol, type Exchange } from '../core/markets';
import { demoNet, liveNet } from './recognize';
import { demoMode } from './service';

const net = () => (demoMode() ? demoNet : liveNet);

const MIC_OF: Record<string, string[]> = {
  MIL: ['xmil', 'etfp'], XETRA: ['xetr'], TDG: ['xetr'], FRA: ['xfra'], LSE: ['xlon'], EPA: ['xpar'], EAM: ['xams'], EBR: ['xbru'], SWX: ['xswx'], MAD: ['xmad'], US: ['xnas', 'xnys', 'arcx', 'bats'],
};

export const suffixFor = (ex: Exchange) => (ex.id === 'TDG' ? '.DE' : ex.suffix);
export const exchangeById = (id: string) => EXCHANGES.find((e) => e.id === id) || null;
export const exchangeIdOf = (symbol: string) => exchangeOfSymbol(symbol)?.id ?? '';

export function withSuffix(ticker: string, ex: Exchange | null): string {
  const t = ticker.trim().toUpperCase();
  if (ex?.id === 'US' && /^[A-Z]{1,5}\.[ABCK]$/.test(t)) return t.replace('.', '-');
  if (!t || t.includes('.') || /=X$|^\^/.test(t) || !ex) return t;
  return t + suffixFor(ex);
}

export interface Probe { symbol: string; name: string | null; currency: string | null; hist: Hist | null; price: number | null }

export async function probe(symbol: string, from: string): Promise<Probe> {
  const today = new Date().toISOString().slice(0, 10);
  try {
    const h = await net().history(symbol, from, today);
    const last = h.bars[h.bars.length - 1];
    return { symbol, name: h.name, currency: h.currency, hist: h.bars.length ? h : null, price: last?.c ?? null };
  } catch { return { symbol, name: null, currency: null, hist: null, price: null }; }
}

export interface Facts { code: string | null; fund: string | null; ter: number | null; name: string | null }

const factsCache = new Map<string, Promise<Facts | null>>();
export function borsaFacts(isin: string): Promise<Facts | null> {
  let p = factsCache.get(isin);
  if (!p) {
    p = (async () => {
      const n = net();
      if (!n.listed || !n.listedCode) return null;
      const rows = (await n.listed(isin).catch(() => [])).filter((r) => r.isin === isin && /^(ETFP|ETCP|MTAA|XMIL|MTA|EXM)$/.test(r.mic));
      if (!rows.length) return null;
      const c = await n.listedCode(rows[0]).catch(() => null);
      return c ? { code: c.code, fund: c.fund, ter: c.ter ?? null, name: rows[0].name } : { code: null, fund: null, ter: null, name: rows[0].name };
    })();
    factsCache.set(isin, p);
  }
  return p;
}

const symCache = new Map<string, Promise<{ isin: string; ter: number | null; fund: string | null; name: string } | null>>();
export function factsOfSymbol(symbol: string): Promise<{ isin: string; ter: number | null; fund: string | null; name: string } | null> {
  const base = symbol.split('.')[0];
  if (!/\.MI$/.test(symbol) || !base) return Promise.resolve(null);
  let p = symCache.get(symbol);
  if (!p) {
    p = (async () => {
      const n = net();
      if (!n.listed || !n.listedCode) return null;
      const rows = (await n.listed(base).catch(() => [])).filter((r) => /^(ETFP|ETCP|MTAA|XMIL|MTA|EXM)$/.test(r.mic)).slice(0, 6);
      for (const r of rows) {
        const c = await n.listedCode(r).catch(() => null);
        if (c?.code === base) return { isin: r.isin, ter: c.ter ?? null, fund: c.fund, name: r.name };
      }
      return null;
    })();
    symCache.set(symbol, p);
    p.then((v) => { if (!v) symCache.delete(symbol); });
  }
  return p;
}

const listCache = new Map<string, Promise<Listing[]>>();
export function listingsOf(isin: string): Promise<Listing[]> {
  let p = listCache.get(isin);
  if (!p) { p = (net().listings?.(isin) ?? Promise.resolve([])).catch(() => [] as Listing[]); listCache.set(isin, p); }
  return p;
}

export async function symbolFor(isin: string | null, current: string, ex: Exchange): Promise<string | null> {
  const suf = suffixFor(ex);
  if (isin) {
    if (ex.id === 'MIL') { const f = await borsaFacts(isin); if (f?.code) return f.code + suf; }
    const mics = MIC_OF[ex.id] || [];
    const l = (await listingsOf(isin)).find((x) => mics.includes(x.mic) && x.ticker && x.ticker !== '-');
    if (l) return l.ticker + suf;
  }
  const base = current.split('.')[0];
  return base ? base + suf : null;
}

export type Fx = (d: string) => number | null;
const fxCache = new Map<string, Promise<Fx | null>>();
export function fxFor(cur: string, from: string, acct = 'EUR'): Promise<Fx | null> {
  if (!cur || cur === acct) return Promise.resolve(null);
  const key = `${cur}|${from}`;
  let p = fxCache.get(key);
  if (!p) {
    const pence = cur === 'GBp' || cur === 'GBX';
    const today = new Date().toISOString().slice(0, 10);
    p = net().history(`${acct}${pence ? 'GBP' : cur}=X`, from, today).then((h) => {
      if (!h.bars.length) return null;
      return (d: string) => {
        let v: number | null = null;
        for (const b of h.bars) { if (b.d <= d) v = b.c; else break; }
        v = v ?? h.bars[0].c;
        return v ? 1 / (v * (pence ? 100 : 1)) : null;
      };
    }).catch(() => null);
    fxCache.set(key, p);
  }
  return p;
}

export async function searchHits(q: string): Promise<{ symbol: string; name: string; exchange: string; type: string }[]> {
  const s = q.trim();
  if (s.length < 2) return [];
  const n = net();
  const [a, b] = await Promise.all([n.search(s).catch(() => []), n.lookup(s).then((r) => r.hits).catch(() => [])]);
  const seen = new Set<string>();
  return [...a, ...b].filter((h) => h.symbol && !seen.has(h.symbol) && seen.add(h.symbol) && /ETF|EQUITY|MUTUALFUND|BOND|ETC|ETP/i.test(h.type || 'EQUITY')).slice(0, 12);
}
