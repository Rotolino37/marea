export interface RebItem { key: string; name: string; price: number; value: number; target: number }
export interface RebLine { key: string; name: string; price: number; now: number; target: number; shares: number; amount: number; after: number }
export interface RebResult { lines: RebLine[]; spent: number; fees: number; left: number; drift: number }

export function rebalance(items: RebItem[], cash: number, fee: number, sell = false): RebResult {
  const live = items.filter((x) => x.price > 0);
  const tsum = live.reduce((s, x) => s + x.target, 0) || 1;
  const tw = new Map(live.map((x) => [x.key, x.target / tsum]));
  const shares = new Map(live.map((x) => [x.key, 0]));
  const value = new Map(live.map((x) => [x.key, x.value]));
  let budget = cash, fees = 0;
  const total0 = live.reduce((s, x) => s + x.value, 0);
  if (sell) {
    const total = total0 + cash;
    for (const x of live) {
      const diff = total * tw.get(x.key)! - x.value;
      if (diff < 0) {
        const n = -Math.floor(-diff / x.price);
        if (n < 0 && -n * x.price > fee * 4) { shares.set(x.key, n); value.set(x.key, x.value + n * x.price); budget += -n * x.price - fee; fees += fee; }
      }
    }
  }
  for (let guard = 0; guard < 100000; guard++) {
    const total = [...value.values()].reduce((s, v) => s + v, 0) + budget;
    let best: RebItem | null = null, bestGap = 0;
    for (const x of live) {
      const n = shares.get(x.key)!;
      if (n < 0) continue;
      const need = x.price + (n === 0 ? fee : 0);
      if (need > budget + 1e-9) continue;
      const gap = (total * tw.get(x.key)! - value.get(x.key)!) / (total * tw.get(x.key)! || 1);
      if (gap > bestGap) { bestGap = gap; best = x; }
    }
    if (!best || bestGap <= 0) break;
    const n = shares.get(best.key)!;
    if (n === 0) { budget -= fee; fees += fee; }
    budget -= best.price; shares.set(best.key, n + 1); value.set(best.key, value.get(best.key)! + best.price);
  }
  const totalAfter = [...value.values()].reduce((s, v) => s + v, 0) || 1;
  const lines = live.map((x) => ({ key: x.key, name: x.name, price: x.price, now: total0 ? (x.value / total0) * 100 : 0, target: tw.get(x.key)! * 100,
    shares: shares.get(x.key)!, amount: shares.get(x.key)! * x.price, after: (value.get(x.key)! / totalAfter) * 100 }));
  const drift = lines.reduce((s, l) => s + Math.abs(l.after - l.target), 0) / 2;
  return { lines, spent: lines.reduce((s, l) => s + Math.max(0, l.amount), 0), fees, left: budget, drift };
}
