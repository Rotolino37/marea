import type { Series } from './engine';

const TRADING_DAYS = 252;
const mean = (x: number[]) => (x.length ? x.reduce((a, b) => a + b, 0) / x.length : 0);
const variance = (x: number[], m = mean(x)) => (x.length > 1 ? x.reduce((a, b) => a + (b - m) ** 2, 0) / (x.length - 1) : 0);
const std = (x: number[]) => Math.sqrt(variance(x));
const quantile = (sorted: number[], q: number) => { const i = (sorted.length - 1) * q, lo = Math.floor(i); return sorted[lo] + (sorted[Math.min(lo + 1, sorted.length - 1)] - sorted[lo]) * (i - lo); };

export function logReturns(prices: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < prices.length; i++) out.push(prices[i] > 0 && prices[i - 1] > 0 ? Math.log(prices[i] / prices[i - 1]) : 0);
  return out;
}

export interface Split { train: [number, number]; valid: [number, number]; test: [number, number] }
export function temporalSplit(n: number, embargo = 1, shares: [number, number] = [0.6, 0.2]): Split {
  const a = Math.floor(n * shares[0]), b = Math.floor(n * (shares[0] + shares[1]));
  return { train: [0, a], valid: [Math.min(a + embargo, b), b], test: [Math.min(b + embargo, n), n] };
}

export class Scaler {
  private constructor(public kind: 'standard' | 'minmax', private shift: number[], private scale: number[]) {}
  static fit(rows: number[][], kind: 'standard' | 'minmax' = 'standard'): Scaler {
    const cols = rows[0]?.length ?? 0, shift: number[] = [], scale: number[] = [];
    for (let j = 0; j < cols; j++) {
      const c = rows.map((r) => r[j]);
      if (kind === 'standard') { const m = mean(c); shift.push(m); scale.push(std(c) || 1); }
      else { const lo = Math.min(...c), hi = Math.max(...c); shift.push(lo); scale.push(hi - lo || 1); }
    }
    return new Scaler(kind, shift, scale);
  }
  apply(rows: number[][]): number[][] { return rows.map((r) => r.map((v, j) => (v - this.shift[j]) / this.scale[j])); }
}

const LOOKBACK = 60;
export interface Dataset { x: number[][]; y: number[]; at: number[] }

export function dataset(prices: number[], horizon = 1): Dataset {
  const r = logReturns(prices);
  const d: Dataset = { x: [], y: [], at: [] };
  for (let t = LOOKBACK; t + horizon <= r.length; t++) {
    const past = r.slice(t - LOOKBACK, t);
    const w5 = past.slice(-5), w20 = past.slice(-20);
    let peak = 0, run = 0, down = 0;
    for (const v of w20) { run += v; peak = Math.max(peak, run); down = run - peak; }
    d.x.push([past[LOOKBACK - 1], past[LOOKBACK - 2], past[LOOKBACK - 3], mean(w5), mean(w20), mean(past), std(w5), std(w20), down]);
    d.y.push(r.slice(t, t + horizon).reduce((a, b) => a + b, 0));
    d.at.push(t);
  }
  return d;
}

function ridge(x: number[][], y: number[], lambda: number): number[] {
  const p = (x[0]?.length ?? 0) + 1;
  const a = Array.from({ length: p }, () => new Array(p + 1).fill(0));
  x.forEach((row, i) => {
    const v = [1, ...row];
    for (let j = 0; j < p; j++) { for (let k = 0; k < p; k++) a[j][k] += v[j] * v[k]; a[j][p] += v[j] * y[i]; }
  });
  for (let j = 1; j < p; j++) a[j][j] += lambda * x.length;
  for (let c = 0; c < p; c++) {
    let piv = c;
    for (let i = c + 1; i < p; i++) if (Math.abs(a[i][c]) > Math.abs(a[piv][c])) piv = i;
    [a[c], a[piv]] = [a[piv], a[c]];
    const div = a[c][c] || 1e-12;
    for (let k = c; k <= p; k++) a[c][k] /= div;
    for (let i = 0; i < p; i++) if (i !== c) { const f = a[i][c]; if (f) for (let k = c; k <= p; k++) a[i][k] -= f * a[c][k]; }
  }
  return a.map((row) => row[p]);
}
const predict = (w: number[], x: number[][]) => x.map((r) => r.reduce((s, v, j) => s + v * w[j + 1], w[0]));
const mse = (p: number[], y: number[]) => mean(p.map((v, i) => (v - y[i]) ** 2));

const phi = (z: number) => {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804 * Math.exp((-z * z) / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - p : p;
};

export interface Forecast {
  horizon: number; samples: number; tested: number; lambda: number;
  skill: number; skillDrift: number; dmP: number; hit: number; hitP: number;
  verdict: 'signal' | 'none' | 'short';
  next: number | null; bandLow: number; bandHigh: number;
}

export function walkForward(prices: number[], horizon = 1): Forecast {
  const r = logReturns(prices);
  const sigma = ewmaVol(r) * Math.sqrt(horizon);
  const base = { horizon, bandLow: Math.exp(-1.645 * sigma) - 1, bandHigh: Math.exp(1.645 * sigma) - 1 };
  const d = dataset(prices, horizon);
  const n = d.y.length;
  if (n < 300) return { ...base, samples: n, tested: 0, lambda: 0, skill: 0, skillDrift: 0, dmP: 1, hit: 0, hitP: 1, verdict: 'short', next: null };
  const cut = temporalSplit(n, horizon);
  const slice = <T,>(a: T[], [i, j]: [number, number]) => a.slice(i, j);
  const s0 = Scaler.fit(slice(d.x, cut.train));
  const xt = s0.apply(slice(d.x, cut.train)), xv = s0.apply(slice(d.x, cut.valid)), yv = slice(d.y, cut.valid);
  let lambda = 1, bestErr = Infinity;
  for (const l of [0.01, 0.1, 1, 10, 100]) { const e = mse(predict(ridge(xt, slice(d.y, cut.train), l), xv), yv); if (e < bestErr) { bestErr = e; lambda = l; } }

  const pred: number[] = [], drift: number[] = [], truth: number[] = [];
  const step = 21;
  for (let i = cut.test[0]; i < n; i += step) {
    const known = i - horizon;
    const scaler = Scaler.fit(d.x.slice(0, known));
    const w = ridge(scaler.apply(d.x.slice(0, known)), d.y.slice(0, known), lambda);
    const m = mean(d.y.slice(0, known));
    for (let j = i; j < Math.min(i + step, n); j++) { pred.push(predict(w, scaler.apply([d.x[j]]))[0]); drift.push(m); truth.push(d.y[j]); }
  }
  const eModel = mse(pred, truth), eStay = mean(truth.map((v) => v * v)), eDrift = mse(drift, truth);
  const loss = truth.map((v, i) => v * v - (v - pred[i]) ** 2);
  const lm = mean(loss);
  let lrv = variance(loss, lm);
  for (let k = 1; k < horizon; k++) lrv += 2 * (1 - k / horizon) * mean(loss.slice(k).map((v, i) => (v - lm) * (loss[i] - lm)));
  const dm = lrv > 0 ? lm / Math.sqrt(lrv / loss.length) : 0;
  const moved = truth.map((v, i) => [v, pred[i]]).filter(([v]) => Math.abs(v) > 1e-9);
  const hit = moved.filter(([v, p]) => Math.sign(v) === Math.sign(p)).length / (moved.length || 1);
  const upShare = moved.filter(([v]) => v > 0).length / (moved.length || 1);
  const naive = Math.max(upShare, 1 - upShare);
  const eff = Math.max(1, moved.length / horizon);
  const hitP = 1 - phi((hit - naive) / Math.sqrt((naive * (1 - naive)) / eff || 1));
  const skill = 1 - eModel / (eStay || 1e-12), skillDrift = 1 - eModel / (eDrift || 1e-12), dmP = 1 - phi(dm);
  const verdict = skill > 0 && skillDrift > 0 && dmP < 0.05 && hitP < 0.05 ? 'signal' : 'none';
  let next: number | null = null;
  if (verdict === 'signal') {
    const scaler = Scaler.fit(d.x);
    const w = ridge(scaler.apply(d.x), d.y, lambda);
    const tail = dataset([...prices, ...new Array(horizon).fill(prices[prices.length - 1])], horizon);
    next = Math.exp(predict(w, scaler.apply([tail.x[tail.x.length - 1]]))[0]) - 1;
  }
  return { ...base, samples: n, tested: truth.length, lambda, skill, skillDrift, dmP, hit, hitP, verdict, next };
}

export function ewmaVol(returns: number[], decay = 0.94): number {
  if (!returns.length) return 0;
  const seed = returns.slice(0, 20);
  let v = mean(seed.map((x) => x * x));
  for (const x of returns.slice(20)) v = decay * v + (1 - decay) * x * x;
  return Math.sqrt(v);
}

export interface Risk { days: number; volatility: number; volNow: number; annualReturn: number; maxDrawdown: number; drawdown: number; from: string | null; to: string | null; var95: number; worst: number; best: number; sharpe: number | null }

export function riskOf(series: Series, riskFree = 0.02): Risk | null {
  if (series.length < 40) return null;
  const p = series.map((x) => x[1]), r = logReturns(p);
  let peak = p[0], peakAt = 0, maxDrawdown = 0, from: string | null = null, to: string | null = null;
  p.forEach((v, i) => { if (v > peak) { peak = v; peakAt = i; } const dd = v / peak - 1; if (dd < maxDrawdown) { maxDrawdown = dd; from = series[peakAt][0]; to = series[i][0]; } });
  const sorted = [...r].sort((a, b) => a - b);
  const volatility = std(r) * Math.sqrt(TRADING_DAYS);
  const years = (Date.parse(series[series.length - 1][0]) - Date.parse(series[0][0])) / (365.25 * 864e5);
  const annualReturn = years > 0 ? Math.pow(p[p.length - 1] / p[0], 1 / years) - 1 : 0;
  return { days: r.length, volatility, volNow: ewmaVol(r) * Math.sqrt(TRADING_DAYS), annualReturn, maxDrawdown, drawdown: p[p.length - 1] / peak - 1, from, to,
    var95: Math.exp(quantile(sorted, 0.05)) - 1, worst: Math.exp(sorted[0]) - 1, best: Math.exp(sorted[sorted.length - 1]) - 1, sharpe: years >= 1 && volatility ? (annualReturn - riskFree) / volatility : null };
}

export function aligned(list: Series[]): { dates: string[]; prices: number[][] } {
  const maps = list.map((s) => new Map(s));
  const dates = (list[0] || []).map((x) => x[0]).filter((d) => maps.every((m) => m.has(d)));
  return { dates, prices: maps.map((m) => dates.map((d) => m.get(d)!)) };
}

export interface PortfolioRisk { risk: Risk; contributions: { key: string; weight: number; share: number; volatility: number }[]; correlation: { a: string; b: string; value: number }[]; diversification: number; overlapDays: number }

export function portfolioRisk(items: { key: string; weight: number; series: Series }[], window = 756): PortfolioRisk | null {
  const live = items.filter((x) => x.weight > 0 && x.series.length > 60);
  const total = live.reduce((s, x) => s + x.weight, 0);
  if (!live.length || !total) return null;
  const { dates, prices } = aligned(live.map((x) => x.series.slice(-window)));
  if (dates.length < 60) return null;
  const w = live.map((x) => x.weight / total);
  const rs = prices.map(logReturns);
  const ms = rs.map((r) => mean(r));
  const n = rs[0].length;
  const cov = rs.map((a, i) => rs.map((b, j) => { let s = 0; for (let k = 0; k < n; k++) s += (a[k] - ms[i]) * (b[k] - ms[j]); return s / (n - 1); }));
  const mix = cov.map((row) => row.reduce((s, c, j) => s + c * w[j], 0));
  const pv = mix.reduce((s, m, i) => s + m * w[i], 0) || 1e-12;
  const index: Series = [[dates[0], 100]];
  for (let k = 0; k < n; k++) index.push([dates[k + 1], index[k][1] * (1 + rs.reduce((s, r, i) => s + w[i] * (Math.exp(r[k]) - 1), 0))]);
  const vols = cov.map((row, i) => Math.sqrt(row[i]));
  const correlation: PortfolioRisk['correlation'] = [];
  for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) correlation.push({ a: live[i].key, b: live[j].key, value: cov[i][j] / (vols[i] * vols[j] || 1) });
  const risk = riskOf(index);
  if (!risk) return null;
  return { risk, overlapDays: dates.length, diversification: 1 - Math.sqrt(pv) / (vols.reduce((s, v, i) => s + v * w[i], 0) || 1),
    contributions: live.map((x, i) => ({ key: x.key, weight: w[i], share: (w[i] * mix[i]) / pv, volatility: vols[i] * Math.sqrt(TRADING_DAYS) })).sort((a, b) => b.share - a.share),
    correlation: correlation.sort((a, b) => b.value - a.value) };
}
