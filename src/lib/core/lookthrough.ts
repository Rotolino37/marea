export interface Weight { name: string; pct: number; isin?: string }
export interface FundProfile { holdings: Weight[]; countries: Weight[]; sectors: Weight[]; holdingsCount: number | null; topWeight: number | null }

const num = (s: string) => parseFloat(s.replace(/\./g, '').replace(',', '.'));
const unescape = (s: string) => s.replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();

function rows(html: string, kind: 'countries' | 'sectors'): Weight[] {
  const out: Weight[] = [];
  const re = new RegExp(`tl_etf-holdings_${kind}_value_name"[^>]*>([^<]+)<[\\s\\S]*?tl_etf-holdings_${kind}_value_percentage"[^>]*>\\s*([\\d.,]+)%`, 'g');
  for (let m; (m = re.exec(html)); ) out.push({ name: unescape(m[1]), pct: num(m[2]) });
  return out;
}

export function parseProfile(html: string): FundProfile | null {
  const holdings: Weight[] = [];
  const re = /tl_etf-holdings_top-holdings_link_name"[^>]*?href="[^"]*?\/([A-Z]{2}[A-Z0-9]{9}\d)"[^>]*?title="([^"]*)"[\s\S]*?tl_etf-holdings_top-holdings_value_percentage"[^>]*>\s*([\d.,]+)%/g;
  for (let m; (m = re.exec(html)); ) holdings.push({ isin: m[1], name: unescape(m[2]), pct: num(m[3]) });
  const countries = rows(html, 'countries'), sectors = rows(html, 'sectors');
  if (!holdings.length && !countries.length && !sectors.length) return null;
  const cnt = html.match(/tl_etf-holdings_top-holdings_count"[^>]*>\s*\D*([\d.]+)/)?.[1];
  const tw = html.match(/tl_etf-holdings_top-holdings_weight"[^>]*>\s*([\d.,]+)%/)?.[1];
  return { holdings, countries, sectors, holdingsCount: cnt ? +cnt.replace(/\./g, '') : null, topWeight: tw ? num(tw) : null };
}

export interface Exposure { name: string; pct: number }
const OTHER = /^(altri|other|others|sonstige|autres|otros)$/i;

export function aggregate(items: { weight: number; list: Weight[] }[]): Exposure[] {
  const m = new Map<string, number>();
  let other = 0;
  for (const it of items) {
    let used = 0;
    for (const w of it.list) {
      const v = (it.weight * w.pct) / 100;
      if (OTHER.test(w.name)) { other += v; used += w.pct; continue; }
      m.set(w.name, (m.get(w.name) || 0) + v); used += w.pct;
    }
    if (used < 100) other += (it.weight * (100 - used)) / 100;
  }
  const out = [...m.entries()].map(([name, pct]) => ({ name, pct })).sort((a, b) => b.pct - a.pct);
  if (other > 0.05) out.push({ name: '', pct: other });
  return out;
}

export function holdingsExposure(items: { weight: number; list: Weight[] }[]): (Exposure & { isin: string; funds: number })[] {
  const m = new Map<string, { name: string; pct: number; funds: number }>();
  for (const it of items) for (const w of it.list) {
    if (!w.isin) continue;
    const e = m.get(w.isin) || { name: w.name, pct: 0, funds: 0 };
    e.pct += (it.weight * w.pct) / 100; e.funds++;
    m.set(w.isin, e);
  }
  return [...m.entries()].map(([isin, e]) => ({ isin, ...e })).sort((a, b) => b.pct - a.pct);
}

export function overlap(a: Weight[], b: Weight[]): number {
  const mb = new Map(b.filter((x) => x.isin).map((x) => [x.isin!, x.pct]));
  return a.reduce((s, x) => s + (x.isin && mb.has(x.isin) ? Math.min(x.pct, mb.get(x.isin)!) : 0), 0);
}
