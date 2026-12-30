import { annualCosts, terOf } from '../core/costs';
import { trailing12 } from '../core/dividends';
import { convertToEur, today, type Position, type Series } from '../core/engine';
import { dateIt, money, num, pct } from '../core/format';
import { aggregate, holdingsExposure, type FundProfile } from '../core/lookthrough';
import { rankNews, termsFor, themesFor, type Ranked, type Subject } from '../core/newsrank';
import { norm } from '../core/parse';
import { costsByYear } from '../core/period';
import { checkData, type IssueKey } from '../core/quality';
import { portfolioRisk, riskOf, walkForward, type Forecast, type PortfolioRisk } from '../core/quant';
import { yearlyReturns } from '../core/returns';
import { taxBag } from '../core/taxbag';
import { t, tk } from '../i18n/index.svelte';
import { dividendEvents } from '../market/analysis';
import { app } from '../stores/app.svelte';
import { markets } from '../stores/markets.svelte';

export interface Row { label: string; value: string; tone?: 'up' | 'down' | 'warn'; route?: string }
export interface Block { title: string; rows: Row[]; note?: string; news?: Ranked[] }
export type LiveKey = 'summary' | 'positions' | 'returns' | 'costs' | 'tax' | 'exposure' | 'dividends' | 'risk' | 'news' | 'forecast' | 'quality';

const isStock = (type: string | null | undefined) => /azion|equity|stock/i.test(type || '');
const sign = (v: number | null | undefined): Row['tone'] => (v == null || Math.abs(v) < 0.005 ? undefined : v > 0 ? 'up' : 'down');
const eur = (v: number, d = 0, s = false) => money(app.disp(v), app.displayCurrency, d, s);
const P = (v: number | null | undefined, d = 1, s = true) => pct(v == null ? null : v * 100, d, s);

export const ISSUE: Record<IssueKey, string> = {
  unlinked: tk('Titoli senza borsa'), price: tk('Titoli senza prezzo'), stale: tk('Prezzi non aggiornati'), ter: tk('TER mancante'), isin: tk('ISIN mancante'),
  trades: tk('Operazioni senza quantità o titolo'), cash: tk('Liquidità negativa: mancano versamenti'), oversold: tk('Vendite senza acquisto'),
};

export function storedProfiles(): Record<string, FundProfile | null> {
  try { return Object.fromEntries(Object.entries(JSON.parse(app.settings.lookthrough || '{}') as Record<string, { p: FundProfile | null }>).map(([k, v]) => [k, v.p])); } catch { return {}; }
}

const memo = new Map<string, { sig: string; v: unknown }>();
function cached<T>(key: string, sig: string, make: () => T): T {
  const m = memo.get(key);
  if (m?.sig === sig) return m.v as T;
  const v = make();
  memo.set(key, { sig, v });
  return v;
}

export function currentRisk(): PortfolioRisk | null {
  const items = app.result.positions.filter((p) => p.symbol).map((p) => ({ key: p.symbol!, weight: p.weight, series: eurSeries(p) }));
  const sig = items.map((x) => `${x.key}:${x.weight.toFixed(1)}:${x.series.length}:${x.series.at(-1)?.[0]}`).join('|');
  return cached('risk', sig, () => portfolioRisk(items));
}

function eurSeries(p: Position): Series {
  const s = p.symbol ? app.history[p.symbol] || [] : [];
  const cur = p.inst ? app.currencyOf(p.inst) : 'EUR';
  if (cur === 'EUR') return s;
  return s.map(([d, v]) => [d, convertToEur(v, cur, app.market, d)] as [string, number | null]).filter((x): x is [string, number] => x[1] != null);
}

export function forecastFor(p: Position, horizon: number): Forecast | null {
  const s = p.symbol ? app.history[p.symbol] || [] : [];
  if (s.length < 60) return null;
  return cached(`f:${p.symbol}:${horizon}`, `${s.length}:${s.at(-1)![0]}:${s.at(-1)![1]}`, () => walkForward(s.slice(-2600).map((x) => x[1]), horizon));
}

export function mentioned(q: string): Position[] {
  const words = new Set(norm(q).split(' '));
  const text = ` ${norm(q)} `;
  const names = app.result.positions.map((p) => ({ p, base: norm((p.symbol || '').split('.')[0]), tokens: norm(p.name).split(' ').filter((w) => w.length > 3 && !/^(ucits|xtrackers|ishares|vanguard|amundi|invesco|spdr|core|msci|ftse|acc|dist)$/.test(w)) }));
  const direct = names.filter((x) => (x.base && words.has(x.base)) || (x.p.inst?.isin && text.includes(norm(x.p.inst.isin))));
  if (direct.length) return direct.map((x) => x.p);
  const scored = names.map((x) => ({ p: x.p, n: x.tokens.filter((w) => words.has(w)).length / (x.tokens.length || 1) })).filter((x) => x.n >= 0.5).sort((a, b) => b.n - a.n);
  return scored.filter((x) => x.n === scored[0].n).map((x) => x.p);
}

export function newsSubjects(): Subject[] {
  const r = app.result;
  const out: Subject[] = r.positions.map((p) => ({
    key: p.symbol || p.key, label: p.name, weight: p.weight / 100, kind: 'position' as const,
    terms: isStock(p.inst?.type) ? termsFor(p.name, p.symbol) : [], themes: isStock(p.inst?.type) ? [] : themesFor(p.name),
  }));
  const prof = storedProfiles();
  const items = r.positions.filter((p) => p.inst?.isin && prof[p.inst.isin]).map((p) => ({ weight: p.weight, list: prof[p.inst!.isin!]!.holdings }));
  for (const h of holdingsExposure(items).slice(0, 25)) out.push({ key: h.isin, label: h.name, weight: h.pct / 100, kind: 'holding', terms: termsFor(h.name), themes: [] });
  for (const w of markets.watchlist) if (!out.some((x) => x.key === w.symbol)) out.push({ key: w.symbol, label: w.name || w.symbol, weight: 0.03, kind: 'watch', terms: w.kind === 'stock' ? termsFor(w.name || w.symbol, w.symbol) : [], themes: themesFor(w.name || '') });
  return out;
}

export async function relevantNews(query = '', limit = 12, onlyRelevant = true): Promise<Ranked[]> {
  await markets.loadNews().catch(() => {});
  return rankNews(markets.news, newsSubjects(), { query, limit, onlyRelevant });
}

export async function live(key: LiveKey, query = ''): Promise<Block | null> {
  const r = app.result;
  if (key === 'news') {
    const news = await relevantNews(query, 5);
    return { title: t('Notizie che toccano il tuo portafoglio'), rows: news.length ? [] : [{ label: t('Nessuna notizia attinente negli ultimi giorni'), value: '' }], news };
  }
  if (!r.txs.length) return null;
  if (key === 'summary') return { title: t('Il tuo portafoglio'), rows: [
    { label: t('Valore'), value: eur(r.value, 2) }, { label: t('Versato'), value: eur(r.invested, 2) },
    { label: t('Guadagno lordo'), value: `${eur(r.gain, 2, true)} (${pct(r.gainPct)})`, tone: sign(r.gain) }, { label: t('Netto stimato'), value: eur(r.net, 2, true), tone: sign(r.net) },
    { label: t('Oggi'), value: `${eur(r.dayChange, 2, true)} (${pct(r.dayPct)})`, tone: sign(r.dayChange) }] };
  if (key === 'positions') {
    const by = [...r.positions].sort((a, b) => b.gainPct - a.gainPct);
    return by.length ? { title: t('Posizioni per rendimento'), rows: by.map((p) => ({ label: p.name, value: `${pct(p.gainPct)} · ${eur(p.gain, 0, true)}`, tone: sign(p.gain), route: `asset/${p.key}` })) } : null;
  }
  if (key === 'returns') {
    const y = yearlyReturns(r.series);
    return { title: t('Rendimenti'), rows: [
      { label: t('Annuo ponderato per il capitale'), value: pct(y.mwr), tone: sign(y.mwr) }, { label: t('Annuo ponderato per il tempo'), value: pct(y.twrAnn ?? y.twrTotal), tone: sign(y.twrTotal) },
      ...y.years.slice(0, 4).map((x) => ({ label: String(x.year), value: pct(x.twr), tone: sign(x.twr) }))] };
  }
  if (key === 'costs') {
    const c = annualCosts(r), paid = costsByYear(r);
    return { title: t('Costi'), rows: [
      { label: t('Costo annuo stimato'), value: `${eur(c.total, 2)} (${pct(c.pct, 2, false)})` }, { label: t('TER dei fondi'), value: eur(c.ter, 2) }, { label: t('Imposta di bollo'), value: eur(c.stamp, 2) },
      { label: t('Commissioni ultimi 12 mesi'), value: eur(c.fees, 2) }, { label: t('Pagato finora'), value: eur(paid.reduce((s, x) => s + x.tradeFees + x.fees + x.taxes, 0), 2) }],
      note: c.missing ? t('Il TER manca per alcuni titoli: inseriscilo in Strumenti.') : undefined };
  }
  if (key === 'tax') {
    const b = taxBag(r, app.splits);
    return { title: t('Fisco'), rows: [
      { label: t('Imposta sulle plusvalenze latenti'), value: eur(r.taxEstimate, 2) }, { label: t('Minusvalenze compensabili'), value: eur(b.available, 2) },
      ...b.credits.map((c) => ({ label: t('Scadenza 31/12/{y}', { y: c.expires }), value: eur(c.left, 2) }))] };
  }
  if (key === 'risk') {
    const k = currentRisk();
    if (!k) return null;
    return { title: t('Rischio'), rows: [
      { label: t('Volatilità annua'), value: P(k.risk.volatility, 1, false) }, { label: t('Volatilità attuale'), value: P(k.risk.volNow, 1, false) },
      { label: t('Perdita massima'), value: P(k.risk.maxDrawdown), tone: 'down' }, { label: t('Giornata negativa su 20'), value: P(k.risk.var95), tone: 'down' },
      { label: t('Beneficio di diversificazione'), value: P(k.diversification, 0, false) },
      ...k.contributions.slice(0, 3).map((c) => ({ label: t('Quota di rischio di {x}', { x: c.key }), value: `${P(c.share, 0, false)} · ${t('peso {x}', { x: P(c.weight, 0, false) })}` }))],
      note: t('Calcolato sugli ultimi {n} giorni di borsa con i pesi di oggi.', { n: k.overlapDays }) };
  }
  if (key === 'exposure') {
    const prof = storedProfiles();
    const items = (f: 'countries' | 'sectors') => r.positions.filter((p) => p.inst?.isin && prof[p.inst.isin]).map((p) => ({ weight: p.weight, list: prof[p.inst!.isin!]![f] }));
    const c = aggregate(items('countries')).filter((x) => x.name).slice(0, 4), s = aggregate(items('sectors')).filter((x) => x.name).slice(0, 4);
    if (!c.length && !s.length) return null;
    return { title: t('Esposizione'), rows: [...c, ...s].map((x) => ({ label: x.name, value: pct(x.pct, 1, false) })) };
  }
  if (key === 'dividends') {
    const from = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
    const got = r.txs.filter((x) => x.kind === 'dividend' && x.date >= from).reduce((a, x) => a + x.amount, 0);
    let fwd = 0;
    for (const p of r.positions.filter((x) => x.symbol)) fwd += (convertToEur(trailing12(await dividendEvents(p.symbol!), today()), app.currencyOf(p.inst!), app.market, null) ?? 0) * p.qty;
    return { title: t('Dividendi'), rows: [{ label: t('Incassati negli ultimi 12 mesi'), value: eur(got, 2) }, { label: t('Stima dei prossimi 12 mesi'), value: eur(fwd, 2) }] };
  }
  if (key === 'forecast') {
    const p = mentioned(query)[0] ?? r.positions[0];
    const f = p && forecastFor(p, 1), m = p && forecastFor(p, 21);
    if (!f || !m) return null;
    return { title: t('Prova di previsione su {x}', { x: p.symbol || p.name }), rows: [
      { label: t('Vantaggio sul prezzo di ieri'), value: f.verdict === 'short' ? '–' : P(f.skill, 2), tone: f.verdict === 'signal' ? 'up' : 'warn' },
      { label: t('Direzione indovinata'), value: f.verdict === 'short' ? '–' : P(f.hit, 1, false) },
      { label: t('Giorni di prova fuori campione'), value: num(f.tested, 0) },
      { label: t('Oscillazione probabile in un giorno'), value: `${P(f.bandLow)} / ${P(f.bandHigh)}` }, { label: t('Oscillazione probabile in un mese'), value: `${P(m.bandLow)} / ${P(m.bandHigh)}` }],
      note: f.verdict === 'signal' ? t('Il modello batte la persistenza in modo significativo: il vantaggio può sparire dopo costi e imposte.') : f.verdict === 'short' ? t('Lo storico è troppo breve per una prova attendibile.') : t('Nessun modello qui batte il prezzo di ieri: la direzione non è prevedibile, l’ampiezza sì.') };
  }
  const issues = checkData(r);
  return { title: t('Controllo dei dati'), rows: issues.length ? issues.map((i) => ({ label: t(ISSUE[i.key]), value: `${i.names.slice(0, 3).map((x) => (/^\d{4}-\d\d-\d\d$/.test(x) ? dateIt(x) : x)).join(', ')}${i.names.length > 3 ? ` +${i.names.length - 3}` : ''}`, tone: 'warn' as const, route: i.route })) : [{ label: t('Nessuna anomalia'), value: '', tone: 'up' }] };
}

const r1 = (v: number) => Math.round(v * 10) / 10, r2 = (v: number) => Math.round(v * 100) / 100, f3 = (v: number) => +v.toFixed(3);

export function portfolioContext(share: 'none' | 'weights' | 'full'): unknown {
  if (share === 'none') return null;
  const r = app.result, full = share === 'full', y = yearlyReturns(r.series), c = annualCosts(r);
  return {
    as_of: today(), currency: 'EUR', first_transaction: r.txs[0]?.date ?? null,
    totals: { gain_pct: r2(r.gainPct), day_pct: r2(r.dayPct), cash_pct: r.value ? r1((r.cash / r.value) * 100) : 0, money_weighted_return_pct: y.mwr == null ? null : r2(y.mwr), time_weighted_return_pct: y.twrAnn == null ? null : r2(y.twrAnn),
      yearly_cost_pct: r2(c.pct), tax_rate_pct: app.taxRate, ...(full ? { value: r2(r.value), contributed: r2(r.invested), gain: r2(r.gain), estimated_tax: r2(r.taxEstimate), net_gain: r2(r.net), cash: r2(r.cash), yearly_cost: r2(c.total), realized: r2(r.realized), dividends: r2(r.dividends) } : {}) },
    years: y.years.slice(0, 6).map((x) => ({ year: x.year, time_weighted_pct: x.twr == null ? null : r2(x.twr), partial: x.partial })),
    positions: r.positions.map((p) => ({ name: p.name, symbol: p.symbol, isin: p.inst?.isin ?? null, type: p.inst?.type ?? null, weight_pct: r1(p.weight), gain_pct: r2(p.gainPct), day_pct: p.dayPct == null ? null : r2(p.dayPct), ter_pct: terOf(p.inst), fund_currency: p.inst?.fund_currency ?? null, price_state: p.priceState,
      since: p.first, ...(full ? { quantity: p.qty, average_cost: r2(p.avg), price: r2(p.price), value: r2(p.value), gain: r2(p.gain) } : {}) })),
  };
}

export function riskContext(names: Position[]): unknown {
  const k = currentRisk();
  const one = (p: Position) => { const x = riskOf(eurSeries(p).slice(-1260)); return x && { symbol: p.symbol, volatility_annual_pct: r1(x.volatility * 100), volatility_now_pct: r1(x.volNow * 100), max_drawdown_pct: r1(x.maxDrawdown * 100), drawdown_now_pct: r1(x.drawdown * 100), var95_1d_pct: r2(x.var95 * 100), annual_return_pct: r1(x.annualReturn * 100), days: x.days }; };
  return {
    basis: 'daily log returns in EUR, current weights',
    portfolio: k && { volatility_annual_pct: r1(k.risk.volatility * 100), volatility_now_pct: r1(k.risk.volNow * 100), max_drawdown_pct: r1(k.risk.maxDrawdown * 100), var95_1d_pct: r2(k.risk.var95 * 100), diversification_benefit_pct: r1(k.diversification * 100), days: k.overlapDays,
      risk_share: k.contributions.map((c) => ({ symbol: c.key, weight_pct: r1(c.weight * 100), risk_pct: r1(c.share * 100) })), highest_correlations: k.correlation.slice(0, 5).map((c) => ({ pair: `${c.a} ${c.b}`, value: r2(c.value) })) },
    securities: names.slice(0, 5).map(one).filter(Boolean),
  };
}

export function forecastContext(names: Position[]): unknown {
  return names.slice(0, 3).flatMap((p) => [1, 5, 21].map((h) => {
    const f = forecastFor(p, h);
    return f && { symbol: p.symbol, horizon_days: h, method: 'ridge on log-return features, scaler fitted on past only, expanding walk-forward, embargo = horizon', out_of_sample_days: f.tested,
      skill_vs_persistence: f3(f.skill), skill_vs_drift: f3(f.skillDrift), diebold_mariano_p: f3(f.dmP), direction_hit: f3(f.hit), direction_p: f3(f.hitP), verdict: f.verdict, expected_move_pct: f.next == null ? null : r2(f.next * 100), range_90_pct: [r2(f.bandLow * 100), r2(f.bandHigh * 100)] };
  })).filter(Boolean);
}

export const qualityContext = () => checkData(app.result).map((i) => ({ issue: i.key, items: i.names.slice(0, 8), where: i.route }));
export const newsContext = (list: Ranked[]) => list.map((x, i) => ({ id: `n${i + 1}`, published: new Date(x.story.date).toISOString().slice(0, 16), source: x.story.source, also: x.others.map((o) => o.source), title: x.story.title.slice(0, 220), summary: x.story.summary.slice(0, 260), touches: x.hits.slice(0, 4).map((h) => ({ holding: h.label, via: h.via })), topics: x.topics, tone: x.tone }));
export const day = dateIt;
