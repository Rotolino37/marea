import type { Credit } from './taxbag';

export interface SellInput { qty: number; price: number; avg: number; fee: number; isEtf: boolean; rate: number; credits: Credit[]; year: number }
export interface SellResult { gross: number; cost: number; pl: number; used: number; taxable: number; tax: number; net: number; newCredit: number; creditExpires: number }

export function simulateSell(i: SellInput): SellResult {
  const gross = i.qty * i.price;
  const cost = i.qty * i.avg;
  const pl = gross - i.fee - cost;
  let used = 0, taxable = 0, newCredit = 0;
  if (pl < 0) newCredit = -pl;
  else if (i.isEtf) taxable = pl;
  else {
    let left = pl;
    for (const c of [...i.credits].filter((c) => c.left > 0 && c.expires >= i.year).sort((a, b) => a.expires - b.expires)) {
      const u = Math.min(c.left, left); used += u; left -= u;
      if (left <= 0) break;
    }
    taxable = left;
  }
  const tax = Math.max(0, taxable) * (i.rate / 100);
  return { gross, cost, pl, used, taxable, tax, net: gross - i.fee - tax, newCredit, creditExpires: i.year + 4 };
}
