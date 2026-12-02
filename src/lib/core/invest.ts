// Quanto comprare di ogni titolo con un importo, verso un'allocazione obiettivo, senza vendere.

export interface Item { key: string; price: number; value: number; target: number } // target in % (somma 100)
export interface Buy { key: string; qty: number; cost: number; fee: number; after: number; afterPct: number; targetPct: number }
export interface Plan { buys: Buy[]; spent: number; fees: number; left: number; total: number }

/** Pesi attuali arrotondati al 5% più vicino, con somma esattamente 100 (es. 45,4 · 28,4 · 25,5 → 45 · 30 · 25). */
export function roundWeights(values: number[], step = 5): number[] {
  const tot = values.reduce((s, v) => s + v, 0);
  if (!tot) return values.map((_, i) => (i === 0 ? 100 : 0));
  const x = values.map((v) => (v / tot) * 100);
  const r = x.map((v) => Math.round(v / step) * step);
  let diff = 100 - r.reduce((s, v) => s + v, 0);
  let guard = 100;
  while (diff !== 0 && guard--) {
    const sgn = Math.sign(diff);
    let best = -1, bestErr = -Infinity;
    x.forEach((v, i) => { const err = (v - r[i]) * sgn; if (err > bestErr && r[i] + sgn * step >= 0) { bestErr = err; best = i; } });
    if (best < 0) break;
    r[best] += sgn * step; diff -= sgn * step;
  }
  return r;
}

/**
 * Importo ideale per titolo.
 * rebalance: porta il portafoglio (solo i titoli scelti) il più vicino possibile all'obiettivo, senza vendere.
 * split: divide l'importo secondo le percentuali, ignorando il portafoglio.
 */
export function idealAmounts(items: Item[], budget: number, mode: 'rebalance' | 'split'): number[] {
  const w = items.map((i) => Math.max(0, i.target) / 100);
  if (mode === 'split' || budget <= 0) return w.map((x) => x * Math.max(0, budget));
  const T = items.reduce((s, i) => s + i.value, 0) + budget;
  const gap = items.map((it, k) => w[k] * T - it.value);
  // minimo di Σ(scarto² / peso) con importi ≥ 0: a = max(0, gap − λ·w), λ ≥ 0 tale che Σa = budget
  const sum = (l: number) => gap.reduce((s, g, k) => s + Math.max(0, g - l * w[k]), 0);
  let lo = 0, hi = T * 10 + 1;
  for (let n = 0; n < 200; n++) { const mid = (lo + hi) / 2; if (sum(mid) > budget) lo = mid; else hi = mid; }
  const a = gap.map((g, k) => Math.max(0, g - hi * w[k]));
  const s = a.reduce((x, y) => x + y, 0);
  return s > 0 ? a.map((x) => (x * budget) / s) : w.map((x) => x * budget);
}

export function allocate(items: Item[], amount: number, opt: { mode: 'rebalance' | 'split'; whole: boolean; fee: number; decimals?: number }): Plan {
  const fee = Math.max(0, opt.fee || 0);
  const dec = opt.decimals ?? 4;
  let active = items.map((i) => i.target > 0 && i.price > 0);
  let ideal: number[] = [];
  // le commissioni dipendono da quanti ordini fai: due passaggi, poi i titoli con importi troppo piccoli escono
  for (let pass = 0; pass < 3; pass++) {
    const orders = active.filter(Boolean).length;
    const budget = Math.max(0, amount - orders * fee);
    const sub = items.map((i, k) => (active[k] ? i : { ...i, target: 0 }));
    const tw = sub.reduce((s, i) => s + i.target, 0) || 1;
    ideal = idealAmounts(sub.map((i) => ({ ...i, target: (i.target / tw) * 100 })), budget, opt.mode);
    const next = active.map((a, k) => a && ideal[k] > Math.max(0.01, opt.whole ? items[k].price * 0.5 : 0.01));
    if (next.every((x, k) => x === active[k])) break;
    active = next;
  }

  let qty = items.map((i, k) => (active[k] ? (opt.whole ? Math.floor(ideal[k] / i.price + 1e-9) : Math.floor((ideal[k] / i.price) * 10 ** dec) / 10 ** dec) : 0));
  const cost = () => qty.reduce((s, q, k) => s + q * items[k].price, 0) + qty.filter((q) => q > 0).length * fee;

  if (opt.whole) {
    // quote intere: aggiungo una quota alla volta dove riduce di più lo scarto dall'obiettivo, finché ci sta nel budget
    const T = (opt.mode === 'rebalance' ? items.reduce((s, i) => s + i.value, 0) : 0) + amount;
    // obiettivo su tutti i titoli scelti (anche quelli esclusi dal calcolo ideale, per esempio perché una quota costa più dell'importo)
    const tw = items.reduce((s, i) => s + Math.max(0, i.target), 0) || 1;
    const goal = items.map((i) => (Math.max(0, i.target) / tw) * T);
    const held = (k: number) => (opt.mode === 'rebalance' ? items[k].value : 0) + qty[k] * items[k].price;
    for (let n = 0; n < 10_000; n++) {
      let best = -1, bestGain = 0;
      items.forEach((it, k) => {
        if (!(it.target > 0) || !(it.price > 0)) return;
        const extra = it.price + (qty[k] === 0 ? fee : 0);
        if (cost() + extra > amount + 1e-9) return;
        const dev = held(k) - goal[k];
        const gain = dev * dev - (dev + it.price) * (dev + it.price);
        if (gain > bestGain) { bestGain = gain; best = k; }
      });
      if (best < 0) break;
      qty[best] += 1;
    }
  }
  qty = qty.map((q) => Math.max(0, q));

  const spentShares = qty.reduce((s, q, k) => s + q * items[k].price, 0);
  const fees = qty.filter((q) => q > 0).length * fee;
  const totalAfter = items.reduce((s, i, k) => s + i.value + qty[k] * i.price, 0);
  const tw = items.reduce((s, i) => s + i.target, 0) || 1;
  const buys: Buy[] = items.map((i, k) => {
    const after = i.value + qty[k] * i.price;
    return { key: i.key, qty: qty[k], cost: qty[k] * i.price, fee: qty[k] > 0 ? fee : 0, after, afterPct: totalAfter ? (after / totalAfter) * 100 : 0, targetPct: (i.target / tw) * 100 };
  });
  return { buys, spent: spentShares, fees, left: amount - spentShares - fees, total: totalAfter };
}
