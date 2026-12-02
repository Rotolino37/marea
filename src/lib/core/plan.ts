// Simulatori: piano FIRE, PAC, obiettivo. Calcolo mensile, importi nominali; l'inflazione serve per i confronti in "euro di oggi".

export interface FireInput {
  age: number;              // età attuale
  start: number;            // capitale già investito
  startCost?: number;       // quanto di quel capitale sono versamenti (per stimare le tasse)
  monthly: number;          // investimento mensile
  monthlyGrowth: number;    // aumento annuo dell'investimento mensile, %
  spend: number;            // spesa mensile desiderata, in euro di oggi
  targetAge: number;        // età a cui vorresti smettere
  income: { from: number; monthly: number }[]; // pensione, affitti… netti, in euro di oggi
  oneOff: { age: number; amount: number }[];    // TFR, eredità…, nominali
  returns: [number, number, number];            // pessimistico, medio, ottimistico (%)
  inflation: number;        // %
  tax: number;              // % sulle plusvalenze
  withdrawal: number;       // % annuo prelevabile
  horizon: number;          // età fino a cui simulare
}

export interface YearRow { age: number; capital: number; contributed: number; needed: number; fire: boolean }
export interface Scenario { rate: number; fireAge: number | null; rows: YearRow[]; capitalAtFire: number | null; neededAtFire: number | null }

const otherIncomeAt = (inp: FireInput, age: number) => inp.income.filter((x) => age >= x.from).reduce((s, x) => s + x.monthly, 0);

/**
 * Capitale che serve a quell'età: la spesa non coperta da pensione e altre entrate, rivalutata per l'inflazione,
 * divisa per il tasso di prelievo; lordizzata per le tasse sulla quota di guadagno dei prelievi.
 */
export function neededAt(inp: FireInput, age: number, gainShare: number): number {
  const years = age - inp.age;
  const gap = Math.max(0, inp.spend - otherIncomeAt(inp, age)) * Math.pow(1 + inp.inflation / 100, years);
  const gross = gap / (1 - (inp.tax / 100) * Math.max(0, Math.min(1, gainShare)));
  return (gross * 12) / (inp.withdrawal / 100);
}

export function simulateFire(inp: FireInput, rate: number): Scenario {
  const r = Math.pow(1 + rate / 100, 1 / 12) - 1;
  let cap = inp.start, cost = inp.startCost ?? inp.start, monthly = inp.monthly;
  let fireAge: number | null = null, capitalAtFire: number | null = null, neededAtFire: number | null = null;
  const rows: YearRow[] = [];
  const share = () => (cap > 0 ? Math.max(0, 1 - cost / cap) : 0);
  rows.push({ age: inp.age, capital: cap, contributed: cost, needed: neededAt(inp, inp.age, share()), fire: false });
  for (let age = inp.age; age < inp.horizon; age++) {
    const retired = fireAge != null;
    for (let m = 0; m < 12; m++) {
      cap *= 1 + r;
      if (!retired) { cap += monthly; cost += monthly; }
      else {
        const years = age - inp.age + m / 12;
        const gap = Math.max(0, inp.spend - otherIncomeAt(inp, age)) * Math.pow(1 + inp.inflation / 100, years);
        const g = share();
        const gross = gap / (1 - (inp.tax / 100) * g);
        const before = cap;
        cap = Math.max(0, cap - gross);
        if (before > 0) cost *= cap / before;
      }
    }
    for (const o of inp.oneOff) if (o.age === age + 1) { cap += o.amount; cost += o.amount; }
    if (!retired) monthly *= 1 + inp.monthlyGrowth / 100;
    const need = neededAt(inp, age + 1, share());
    const reached = fireAge == null && cap >= need && age + 1 >= inp.age + 1;
    if (reached) { fireAge = age + 1; capitalAtFire = cap; neededAtFire = need; }
    rows.push({ age: age + 1, capital: cap, contributed: cost, needed: need, fire: fireAge != null });
  }
  return { rate, fireAge, rows, capitalAtFire, neededAtFire };
}

export interface PacInput { start: number; monthly: number; years: number; rate: number; growth: number; tax: number; inflation: number }
export interface PacRow { year: number; capital: number; contributed: number; gain: number; net: number; real: number }

export function simulatePac(p: PacInput): PacRow[] {
  const r = Math.pow(1 + p.rate / 100, 1 / 12) - 1;
  let cap = p.start, cost = p.start, monthly = p.monthly;
  const rows: PacRow[] = [{ year: 0, capital: cap, contributed: cost, gain: 0, net: cap, real: cap }];
  for (let y = 1; y <= p.years; y++) {
    for (let m = 0; m < 12; m++) { cap = cap * (1 + r) + monthly; cost += monthly; }
    monthly *= 1 + p.growth / 100;
    const gain = cap - cost;
    const net = cap - Math.max(0, gain) * (p.tax / 100);
    rows.push({ year: y, capital: cap, contributed: cost, gain, net, real: net / Math.pow(1 + p.inflation / 100, y) });
  }
  return rows;
}

/** Versamento mensile costante che porta al capitale obiettivo. */
export function requiredMonthly(target: number, start: number, years: number, rate: number): number {
  const n = Math.round(years * 12);
  if (n <= 0) return Math.max(0, target - start);
  const r = Math.pow(1 + rate / 100, 1 / 12) - 1;
  const fvStart = start * Math.pow(1 + r, n);
  const factor = r ? (Math.pow(1 + r, n) - 1) / r : n;
  return Math.max(0, (target - fvStart) / factor);
}

/** Rendimento annuo composto (money-weighted, XIRR) dei flussi: versamenti negativi, valore finale positivo. */
export function xirr(flows: { d: string; v: number }[]): number | null {
  if (flows.length < 2) return null;
  const t0 = Date.parse(flows[0].d);
  const yrs = flows.map((f) => (Date.parse(f.d) - t0) / (365.25 * 864e5));
  const npv = (r: number) => flows.reduce((s, f, i) => s + f.v / Math.pow(1 + r, yrs[i]), 0);
  let lo = -0.99, hi = 10;
  if (npv(lo) * npv(hi) > 0) return null;
  for (let k = 0; k < 200; k++) { const mid = (lo + hi) / 2; if (npv(lo) * npv(mid) <= 0) hi = mid; else lo = mid; }
  return ((lo + hi) / 2) * 100;
}
