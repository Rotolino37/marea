// Scheda di uno strumento: dati di Yahoo Finance (quoteSummary) letti dall'app desktop o dal server.
import { api, isLive, isServer } from '../platform';
import { demoDaily } from './demo';

export interface Detail {
  symbol: string; name: string; exchange: string; currency: string; type: string;
  price: number | null; change: number | null; changePct: number | null; marketState: string;
  stats: {
    marketCap: number | null; pe: number | null; forwardPe: number | null; eps: number | null; divYield: number | null;
    beta: number | null; avgVolume: number | null; low52: number | null; high52: number | null; dayLow: number | null; dayHigh: number | null;
    open: number | null; prevClose: number | null; priceToBook: number | null; profitMargin: number | null; revenueGrowth: number | null;
    debtToEquity: number | null; roe: number | null; totalAssets: number | null; expenseRatio: number | null; ytdReturn: number | null;
    threeYear: number | null; fiveYear: number | null; category: string | null; family: string | null; inception: number | null;
  };
  analyst: {
    key: string | null; mean: number | null; count: number | null; low: number | null; target: number | null; high: number | null;
    trend: { strongBuy: number; buy: number; hold: number; sell: number; strongSell: number } | null;
    changes: { date: number; firm: string; action: string; from: string; to: string }[];
  };
  events: { earnings: number | null; exDividend: number | null; dividend: number | null };
  profile: { sector: string | null; industry: string | null; country: string | null; employees: number | null; website: string | null; summary: string | null };
  holdings: { symbol: string; name: string; pct: number }[];
  sectors: { name: string; pct: number }[];
  allocation: { stock: number | null; bond: number | null; cash: number | null };
}

const n = (x: any): number | null => { const v = x && typeof x === 'object' ? x.raw : x; return typeof v === 'number' && Number.isFinite(v) ? v : null; };
const s = (x: any): string | null => (typeof x === 'string' && x.trim() ? x.trim() : null);
const ms = (x: any): number | null => { const v = n(x); return v ? v * 1000 : null; };

/** Converte la risposta grezza in una struttura stabile (moduli e campi possono mancare). */
export function parseDetail(symbol: string, r: any): Detail {
  const p = r?.price || {}, sd = r?.summaryDetail || {}, ks = r?.defaultKeyStatistics || {}, fd = r?.financialData || {};
  const ap = r?.assetProfile || {}, fp = r?.fundProfile || {}, th = r?.topHoldings || {}, ce = r?.calendarEvents || {};
  const tr = (r?.recommendationTrend?.trend || []).find((x: any) => x.period === '0m') || r?.recommendationTrend?.trend?.[0];
  const trend = tr && ['strongBuy', 'buy', 'hold', 'sell', 'strongSell'].some((k) => tr[k] > 0)
    ? { strongBuy: tr.strongBuy || 0, buy: tr.buy || 0, hold: tr.hold || 0, sell: tr.sell || 0, strongSell: tr.strongSell || 0 } : null;
  const price = n(p.regularMarketPrice), change = n(p.regularMarketChange);
  const base = price != null && change != null ? price - change : null;
  return {
    symbol,
    name: s(p.longName) || s(p.shortName) || symbol,
    exchange: s(p.exchangeName) || '',
    currency: s(p.currency) || 'USD',
    type: s(p.quoteType) || 'EQUITY',
    price, change,
    changePct: base ? (change! / base) * 100 : null,
    marketState: s(p.marketState) || '',
    stats: {
      marketCap: n(p.marketCap) ?? n(sd.marketCap), pe: n(sd.trailingPE), forwardPe: n(sd.forwardPE) ?? n(ks.forwardPE), eps: n(ks.trailingEps),
      divYield: n(sd.dividendYield) ?? n(sd.yield) ?? n(sd.trailingAnnualDividendYield), beta: n(sd.beta) ?? n(ks.beta3Year),
      avgVolume: n(sd.averageVolume), low52: n(sd.fiftyTwoWeekLow), high52: n(sd.fiftyTwoWeekHigh), dayLow: n(sd.dayLow), dayHigh: n(sd.dayHigh),
      open: n(sd.open), prevClose: n(sd.previousClose), priceToBook: n(ks.priceToBook), profitMargin: n(fd.profitMargins), revenueGrowth: n(fd.revenueGrowth),
      debtToEquity: n(fd.debtToEquity), roe: n(fd.returnOnEquity), totalAssets: n(sd.totalAssets),
      expenseRatio: n(fp.feesExpensesInvestment?.annualReportExpenseRatio) ?? n(ks.annualReportExpenseRatio) ?? n(sd.expenseRatio),
      ytdReturn: n(ks.ytdReturn), threeYear: n(ks.threeYearAverageReturn), fiveYear: n(ks.fiveYearAverageReturn),
      category: s(fp.categoryName) || s(ks.category), family: s(fp.family) || s(ks.fundFamily), inception: ms(ks.fundInceptionDate),
    },
    analyst: {
      key: s(fd.recommendationKey), mean: n(fd.recommendationMean), count: n(fd.numberOfAnalystOpinions),
      low: n(fd.targetLowPrice), target: n(fd.targetMeanPrice), high: n(fd.targetHighPrice), trend,
      changes: (r?.upgradeDowngradeHistory?.history || []).slice(0, 8).map((h: any) => ({
        date: (h.epochGradeDate || 0) * 1000, firm: String(h.firm || ''), action: String(h.action || ''), from: String(h.fromGrade || ''), to: String(h.toGrade || ''),
      })),
    },
    events: { earnings: ms(ce.earnings?.earningsDate?.[0]), exDividend: ms(ce.exDividendDate) ?? ms(sd.exDividendDate), dividend: ms(ce.dividendDate) },
    profile: {
      sector: s(ap.sector), industry: s(ap.industry), country: s(ap.country), employees: n(ap.fullTimeEmployees),
      website: s(ap.website), summary: s(ap.longBusinessSummary) || s(fp.description) || null,
    },
    holdings: (th.holdings || []).slice(0, 10).map((h: any) => ({ symbol: String(h.symbol || ''), name: String(h.holdingName || h.symbol || ''), pct: (n(h.holdingPercent) || 0) * 100 })).filter((h: { pct: number }) => h.pct > 0),
    sectors: (th.sectorWeightings || []).map((o: any) => { const k = Object.keys(o)[0]; return { name: k, pct: (n(o[k]) || 0) * 100 }; }).filter((x: { pct: number }) => x.pct > 0.05).sort((a: { pct: number }, b: { pct: number }) => b.pct - a.pct),
    allocation: { stock: n(th.stockPosition), bond: n(th.bondPosition), cash: n(th.cashPosition) },
  };
}

const cache = new Map<string, { at: number; d: Detail }>();

export async function fetchDetail(symbol: string, hint?: { name?: string; kind?: string }): Promise<Detail> {
  const c = cache.get(symbol);
  if (c && Date.now() - c.at < 10 * 60_000) return c.d;
  let raw: unknown;
  if (!isLive()) raw = demoRaw(symbol, hint);
  else if (isServer()) raw = await api('/api/markets/detail', { body: { symbol } });
  else { const { invoke } = await import('@tauri-apps/api/core'); raw = await invoke('yahoo_detail', { symbol }); }
  const d = parseDetail(symbol, raw);
  cache.set(symbol, { at: Date.now(), d });
  return d;
}

// ---------- anteprima nel browser: dati inventati ma coerenti ----------
function demoRaw(symbol: string, hint?: { name?: string; kind?: string }) {
  const d = demoDaily(symbol);
  const last = d[d.length - 1].c, prev = d[d.length - 2].c;
  const y = d.slice(-252);
  let h = 0; for (const ch of symbol) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const r = (a: number, b: number, k: number) => a + ((h >>> k) % 1000) / 1000 * (b - a);
  const fund = hint?.kind === 'fund' || /\.(MI|DE|AS|L)$/.test(symbol);
  const fut = hint?.kind === 'commodity' || symbol.endsWith('=F');
  const now = Date.now() / 1000;
  const base: any = {
    price: { longName: hint?.name || symbol, exchangeName: fut ? 'NYMEX' : fund ? 'Milano' : 'NasdaqGS', currency: fund ? 'EUR' : 'USD', quoteType: fut ? 'FUTURE' : fund ? 'ETF' : 'EQUITY',
      regularMarketPrice: { raw: last }, regularMarketChange: { raw: last - prev }, regularMarketChangePercent: { raw: (last - prev) / prev }, marketState: 'CLOSED', marketCap: fut ? undefined : { raw: r(2e10, 2e12, 3) } },
    summaryDetail: { fiftyTwoWeekLow: { raw: Math.min(...y.map((x) => x.l)) }, fiftyTwoWeekHigh: { raw: Math.max(...y.map((x) => x.h)) }, previousClose: { raw: prev }, open: { raw: d[d.length - 1].o },
      dayLow: { raw: d[d.length - 1].l }, dayHigh: { raw: d[d.length - 1].h }, averageVolume: { raw: Math.round(r(2e6, 6e7, 5)) } },
    defaultKeyStatistics: {},
  };
  if (fut) return base;
  if (fund) {
    Object.assign(base.summaryDetail, { totalAssets: { raw: r(5e8, 9e10, 7) }, yield: { raw: r(0, 0.03, 9) } });
    base.defaultKeyStatistics = { ytdReturn: { raw: r(-0.05, 0.2, 4) }, threeYearAverageReturn: { raw: r(0.02, 0.12, 6) }, fiveYearAverageReturn: { raw: r(0.03, 0.11, 8) }, fundInceptionDate: { raw: now - r(3, 15, 2) * 31_536_000 }, beta3Year: { raw: r(0.8, 1.1, 10) } };
    base.fundProfile = { categoryName: 'Global Large-Cap Blend Equity', family: 'iShares', feesExpensesInvestment: { annualReportExpenseRatio: { raw: r(0.0007, 0.0045, 11) } } };
    base.topHoldings = { stockPosition: { raw: 0.995 }, bondPosition: { raw: 0 }, cashPosition: { raw: 0.005 },
      holdings: [['NVDA', 'NVIDIA Corp', 0.052], ['AAPL', 'Apple Inc', 0.047], ['MSFT', 'Microsoft Corp', 0.043], ['AMZN', 'Amazon.com Inc', 0.028], ['META', 'Meta Platforms Inc', 0.019], ['AVGO', 'Broadcom Inc', 0.016], ['GOOGL', 'Alphabet Inc A', 0.015], ['TSLA', 'Tesla Inc', 0.012], ['GOOG', 'Alphabet Inc C', 0.012], ['JPM', 'JPMorgan Chase & Co', 0.009]].map(([s2, nm, p]) => ({ symbol: s2, holdingName: nm, holdingPercent: { raw: p } })),
      sectorWeightings: [['technology', 0.27], ['financial_services', 0.16], ['healthcare', 0.1], ['consumer_cyclical', 0.1], ['industrials', 0.11], ['communication_services', 0.08], ['consumer_defensive', 0.06], ['energy', 0.04], ['basic_materials', 0.035], ['utilities', 0.026], ['realestate', 0.019]].map(([k, v]) => ({ [k]: { raw: v } })) };
    return base;
  }
  Object.assign(base.summaryDetail, { trailingPE: { raw: r(9, 45, 2) }, forwardPE: { raw: r(8, 35, 4) }, dividendYield: { raw: r(0, 0.035, 6) }, beta: { raw: r(0.6, 1.8, 8) }, exDividendDate: { raw: now + r(5, 80, 9) * 86400 } });
  base.defaultKeyStatistics = { trailingEps: { raw: last / r(9, 45, 2) }, priceToBook: { raw: r(1, 20, 10) } };
  const target = last * r(0.92, 1.3, 12);
  base.financialData = { recommendationKey: 'buy', recommendationMean: { raw: r(1.4, 3.2, 3) }, numberOfAnalystOpinions: { raw: Math.round(r(6, 45, 5)) },
    targetLowPrice: { raw: target * 0.78 }, targetMeanPrice: { raw: target }, targetHighPrice: { raw: target * 1.25 }, profitMargins: { raw: r(0.04, 0.35, 7) }, revenueGrowth: { raw: r(-0.05, 0.3, 9) },
    debtToEquity: { raw: r(10, 180, 11) }, returnOnEquity: { raw: r(0.05, 0.45, 13) } };
  base.recommendationTrend = { trend: [{ period: '0m', strongBuy: Math.round(r(2, 14, 2)), buy: Math.round(r(4, 20, 4)), hold: Math.round(r(2, 12, 6)), sell: Math.round(r(0, 3, 8)), strongSell: Math.round(r(0, 2, 10)) }] };
  base.upgradeDowngradeHistory = { history: [
    { epochGradeDate: now - 6 * 86400, firm: 'Morgan Stanley', toGrade: 'Overweight', fromGrade: 'Overweight', action: 'main' },
    { epochGradeDate: now - 19 * 86400, firm: 'Goldman Sachs', toGrade: 'Buy', fromGrade: 'Neutral', action: 'up' },
    { epochGradeDate: now - 33 * 86400, firm: 'Barclays', toGrade: 'Equal-Weight', fromGrade: 'Overweight', action: 'down' },
    { epochGradeDate: now - 51 * 86400, firm: 'JP Morgan', toGrade: 'Overweight', fromGrade: '', action: 'init' },
  ] };
  base.calendarEvents = { earnings: { earningsDate: [{ raw: now + r(10, 70, 3) * 86400 }] }, exDividendDate: base.summaryDetail.exDividendDate };
  base.assetProfile = { sector: 'Technology', industry: 'Software - Infrastructure', country: 'United States', fullTimeEmployees: Math.round(r(2000, 200000, 4)), website: 'https://example.com',
    longBusinessSummary: 'Anteprima con dati di esempio. Nell’app installata qui compare la descrizione della società: attività, mercati in cui opera, prodotti principali e struttura dei ricavi, come riportata da Yahoo Finance.' };
  return base;
}
