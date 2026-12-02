// Portafoglio dimostrativo per l'anteprima nel browser (mai nell'app desktop).
import { fingerprints } from '../core/build';
import type { ImportRow } from '../core/types';
import type { Db } from '../data/db';
import { demoDaily } from './demo';

const PLAN: { symbol: string; alias: string; isin: string; name: string; every: number; qty: number; fund?: string }[] = [
  { symbol: 'XDWD.MI', alias: 'XTR MSCI WORLD 1C', isin: 'IE00BJ0KDQ92', name: 'Xtrackers MSCI World UCITS ETF 1C', every: 1, qty: 3, fund: 'USD' },
  { symbol: 'XD9U.MI', alias: 'XTRA USA USD-1C-AC', isin: 'IE00BJ0KDR00', name: 'Xtrackers MSCI USA UCITS ETF 1C', every: 2, qty: 1, fund: 'USD' },
  { symbol: 'XMME.MI', alias: 'XTR MSCI EM MKT CL1', isin: 'IE00BTJRMP35', name: 'Xtrackers MSCI Emerging Markets UCITS ETF 1C', every: 1, qty: 2, fund: 'USD' },
  { symbol: 'XSX6.MI', alias: 'XTR STO E 600 1CC', isin: 'LU0328475792', name: 'Xtrackers STOXX Europe 600 UCITS ETF 1C', every: 3, qty: 2 },
];

export async function seedDemo(db: Db) {
  const [{ n }] = await db.select<{ n: number }>('SELECT COUNT(*) AS n FROM transactions');
  if (n > 0) return;
  await db.execute("INSERT OR IGNORE INTO accounts(name, currency, created) VALUES('Conto demo', 'EUR', '2024-01-01')");
  const [{ id: acc }] = await db.select<{ id: number }>("SELECT id FROM accounts WHERE name = 'Conto demo'");
  const rows: ImportRow[] = [];
  const base = (r: Partial<ImportRow>): ImportRow => ({
    i: rows.length, date: '', valueDate: null, description: '', fullDesc: null, amount: 0, currency: 'EUR', kind: 'other', sure: true, group: '',
    alias: null, isin: null, ticker: null, exchange: null, quantity: null, price: null, fee: null, tax: null, pending: false, ...r,
  });
  const priceOn = (sym: string, t: number) => { const d = demoDaily(sym); let p = d[0].c; for (const c of d) { if (c.t > t) break; p = c.c; } return p; };
  const now = new Date();
  for (let m = 26; m >= 1; m--) {
    const dep = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - m, 3));
    const day = dep.toISOString().slice(0, 10);
    rows.push(base({ date: day, description: 'Bonifico in entrata', fullDesc: 'Versamento mensile piano di accumulo', amount: m % 6 === 0 ? 1200 : 720, kind: 'deposit' }));
    const buyT = dep.getTime() + 2 * 864e5;
    const bday = new Date(buyT).toISOString().slice(0, 10);
    PLAN.forEach((p) => {
      if (m % p.every !== 0) return;
      const px = priceOn(p.symbol, buyT);
      const amount = -Math.round((px * p.qty + 0) * 100) / 100;
      rows.push(base({ date: bday, description: 'Compravendita Titoli', fullDesc: `Compravendita Titoli ${p.alias} Qta/Val.nom. ${p.qty},000000`, amount, kind: 'buy', alias: p.alias, isin: p.isin, quantity: p.qty, price: -amount / p.qty }));
    });
    if (m % 3 === 0) rows.push(base({ date: day, description: 'Imposta bollo dossier titoli', amount: -2.5, kind: 'tax' }));
  }
  const fps = await fingerprints(acc, rows);
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    await db.execute(
      `INSERT INTO transactions(account_id, import_id, date, value_date, amount, currency, description, full_desc, kind, alias, isin, quantity, price, ord, fingerprint)
       VALUES($1, NULL, $2, NULL, $3, 'EUR', $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [acc, r.date, r.amount, r.description, r.fullDesc, r.kind, r.alias, r.isin, r.quantity, r.price, i + 1, fps[i]]);
  }
  for (const p of PLAN) {
    await db.execute('INSERT OR IGNORE INTO instruments(symbol, name, isin, exchange, mic, currency, fund_currency, type) VALUES($1, $2, $3, $4, $5, $6, $7, $8)',
      [p.symbol, p.name, p.isin, 'Borsa Italiana', 'ETFP', 'EUR', p.fund || 'EUR', 'ETF']);
    const [{ id }] = await db.select<{ id: number }>('SELECT id FROM instruments WHERE symbol = $1', [p.symbol]);
    await db.execute('INSERT OR REPLACE INTO aliases(alias, instrument_id, confirmed) VALUES($1, $2, 1)', [p.alias, id]);
  }
  await db.persist?.();
}
