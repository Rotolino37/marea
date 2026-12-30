import type { PortfolioResult } from './engine';
import { today, toMs } from './engine';
import { simulateFire, simulatePac, requiredMonthly, xirr, type FireInput } from './plan';

export interface PlanParams {
  age: number; start: number | null; monthly: number | null; growth: number; spend: number; targetAge: number; horizon: number;
  income: { from: number; monthly: number }[]; oneOff: { age: number; amount: number }[]; returns: [number, number, number]; inflation: number; withdrawal: number;
  pacYears: number; pacRate: number; goal: number; goalYears: number;
}

export const PLAN_DEFAULTS: PlanParams = {
  age: 35, start: null, monthly: null, growth: 0, spend: 2000, targetAge: 55, horizon: 95, income: [{ from: 67, monthly: 900 }], oneOff: [],
  returns: [5, 7, 9], inflation: 2, withdrawal: 4, pacYears: 20, pacRate: 7, goal: 100000, goalYears: 10,
};

export function loadPlan(json: string | undefined): { p: PlanParams; custom: Set<keyof PlanParams> } {
  let raw: Partial<PlanParams> = {};
  try { raw = JSON.parse(json || '{}') || {}; } catch { raw = {}; }
  const custom = new Set((Object.keys(raw) as (keyof PlanParams)[]).filter((k) => k in PLAN_DEFAULTS && JSON.stringify(raw[k]) !== JSON.stringify(PLAN_DEFAULTS[k])));
  return { p: { ...PLAN_DEFAULTS, ...raw }, custom };
}

export function avgMonthly(r: PortfolioResult): number {
  const s = r.series; if (s.length < 2) return 0;
  const end = s[s.length - 1], from = toMs(today()) - 365 * 864e5;
  const start = s.find((x) => x.t >= from) || s[0];
  const months = Math.max(1, (end.t - start.t) / (30.44 * 864e5));
  return Math.max(0, Math.round((end.invested - start.invested) / months / 10) * 10);
}

export function moneyWeighted(r: PortfolioResult): number | null {
  const flows = r.flows.map((d) => ({ d: d.d, v: -d.amount }));
  if (!flows.length || r.value <= 0) return null;
  flows.push({ d: today(), v: r.value });
  const x = xirr(flows);
  return x != null && Number.isFinite(x) && Math.abs(x) < 80 ? x : null;
}

export function fireInput(p: PlanParams, r: PortfolioResult, taxRate: number): FireInput {
  const start = p.start ?? Math.round(r.value);
  return { age: p.age, start, startCost: p.start == null ? Math.round(r.invested) : start, monthly: p.monthly ?? avgMonthly(r), monthlyGrowth: p.growth, spend: p.spend,
    targetAge: p.targetAge, income: p.income, oneOff: p.oneOff, returns: p.returns, inflation: p.inflation, tax: taxRate, withdrawal: p.withdrawal, horizon: p.horizon };
}

export function planAll(p: PlanParams, r: PortfolioResult, taxRate: number) {
  const input = fireInput(p, r, taxRate);
  const scen = p.returns.map((x) => simulateFire(input, x));
  const need = scen[1].rows.find((x) => x.age === p.targetAge)?.needed ?? scen[1].rows[0].needed;
  const pac = simulatePac({ start: input.start, startCost: input.startCost, monthly: input.monthly, years: p.pacYears, rate: p.pacRate, growth: p.growth, tax: taxRate, inflation: p.inflation });
  const goal = p.returns.map((x) => requiredMonthly(p.goal, input.start, p.goalYears, x));
  return { input, scen, need, progress: Math.min(100, (r.value / need) * 100), pac, goal };
}
