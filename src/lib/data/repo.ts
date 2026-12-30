import { fingerprints } from '../core/build';
import type { Series } from '../core/engine';
import type { Account, AliasLink, ImportRecord, ImportRow, Instrument, Kind, Tx } from '../core/types';
import type { Db } from './db';

const now = () => new Date().toISOString().slice(0, 19);

export interface Profile { signature: string; name: string | null; format: string | null; mapping: string; rules: string | null }

export interface Snapshot {
  accounts: Account[]; tx: Tx[]; aliases: AliasLink[]; instruments: Instrument[];
  imports: ImportRecord[]; profiles: Profile[]; settings: Record<string, string>;
}

export async function loadAll(db: Db): Promise<Snapshot> {
  const [accounts, tx, aliases, instruments, imports, profiles, settings] = await Promise.all([
    db.select<Account>('SELECT * FROM accounts ORDER BY id'),
    db.select<Tx>('SELECT * FROM transactions ORDER BY date, ord'),
    db.select<AliasLink>('SELECT * FROM aliases ORDER BY alias'),
    db.select<Instrument>('SELECT * FROM instruments ORDER BY symbol'),
    db.select<ImportRecord>('SELECT * FROM imports ORDER BY id DESC'),
    db.select<Profile>('SELECT * FROM profiles'),
    db.select<{ key: string; value: string }>('SELECT * FROM settings'),
  ]);
  return { accounts, tx, aliases, instruments, imports, profiles, settings: Object.fromEntries(settings.map((s) => [s.key, s.value])) };
}

export async function setSetting(db: Db, key: string, value: string) {
  await db.execute('INSERT INTO settings(key, value) VALUES($1, $2) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, value]);
}

export async function ensureAccount(db: Db, name: string, currency = 'EUR'): Promise<number> {
  await db.execute('INSERT OR IGNORE INTO accounts(name, currency, created) VALUES($1, $2, $3)', [name.trim(), currency, now()]);
  const [a] = await db.select<{ id: number }>('SELECT id FROM accounts WHERE name = $1', [name.trim()]);
  return a.id;
}

export async function renameAccount(db: Db, id: number, name: string) {
  await db.execute('UPDATE accounts SET name = $1 WHERE id = $2', [name.trim(), id]);
}

export async function findDuplicates(db: Db, accountId: number, rows: ImportRow[]): Promise<Set<number>> {
  const fps = await fingerprints(accountId, rows);
  const dup = new Set<number>();
  for (let i = 0; i < fps.length; i += 400) {
    const chunk = fps.slice(i, i + 400);
    const found = await db.select<{ fingerprint: string }>(
      `SELECT fingerprint FROM transactions WHERE fingerprint IN (${chunk.map((_, j) => '$' + (j + 1)).join(',')})`, chunk);
    const set = new Set(found.map((f) => f.fingerprint));
    chunk.forEach((fp, j) => { if (set.has(fp)) dup.add(i + j); });
  }
  return dup;
}

export interface ImportOptions {
  accountId: number; filename: string; format: string | null; rows: ImportRow[];
  profile?: { signature: string; mapping: unknown; rules: Record<string, Kind>; name: string };
}

export async function importRows(db: Db, o: ImportOptions): Promise<{ importId: number; added: number; duplicates: number; skippedPending: number }> {
  const rows = o.rows.filter((r) => !r.pending && r.kind !== 'ignore');
  const skippedPending = o.rows.filter((r) => r.pending).length;
  const fps = await fingerprints(o.accountId, rows);
  const [{ m }] = await db.select<{ m: number | null }>('SELECT MAX(ord) AS m FROM transactions');
  const base = m || 0;
  const imp = await db.execute('INSERT INTO imports(account_id, filename, format, at, rows_total, rows_new, rows_dup) VALUES($1, $2, $3, $4, $5, 0, 0)',
    [o.accountId, o.filename, o.format, now(), o.rows.length]);
  const importId = imp.lastInsertId!;
  let added = 0, duplicates = 0;
  try {
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const res = await db.execute(
      `INSERT OR IGNORE INTO transactions(account_id, import_id, date, value_date, amount, currency, description, full_desc, kind, alias, isin, exchange, quantity, price, fee, tax, ord, fingerprint)
       VALUES($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)`,
      [o.accountId, importId, r.date, r.valueDate, r.amount, r.currency, r.description, r.fullDesc, r.kind, r.alias, r.isin, r.exchange, r.quantity, r.price, r.fee, r.tax, base + i + 1, fps[i]]);
    if (res.rowsAffected > 0) {
      added++;
      if (r.alias) await db.execute('INSERT OR IGNORE INTO aliases(alias, instrument_id, confirmed) VALUES($1, NULL, 0)', [r.alias]);
    } else duplicates++;
  }
  } catch (e) {
    await undoImport(db, importId).catch(() => {});
    throw e;
  }
  await db.execute('UPDATE imports SET rows_new = $1, rows_dup = $2 WHERE id = $3', [added, duplicates, importId]);
  if (o.profile) {
    await db.execute(
      `INSERT INTO profiles(signature, name, format, mapping, rules, updated) VALUES($1, $2, $3, $4, $5, $6)
       ON CONFLICT(signature) DO UPDATE SET mapping = excluded.mapping, rules = excluded.rules, format = excluded.format, updated = excluded.updated`,
      [o.profile.signature, o.profile.name, o.format, JSON.stringify(o.profile.mapping), JSON.stringify(o.profile.rules), now()]);
  }
  if (!added) await db.execute('DELETE FROM imports WHERE id = $1 AND rows_new = 0', [importId]);
  await db.persist?.();
  return { importId, added, duplicates, skippedPending };
}

export async function undoImport(db: Db, id: number) {
  await db.execute('DELETE FROM transactions WHERE import_id = $1', [id]);
  await db.execute('DELETE FROM imports WHERE id = $1', [id]);
  await db.execute('DELETE FROM aliases WHERE instrument_id IS NULL AND alias NOT IN (SELECT alias FROM transactions WHERE alias IS NOT NULL)');
  await db.persist?.();
}

export async function updateTx(db: Db, id: number, patch: Partial<Pick<Tx, 'kind' | 'alias' | 'quantity' | 'price'>>) {
  for (const [k, v] of Object.entries(patch)) await db.execute(`UPDATE transactions SET ${k} = $1 WHERE id = $2`, [v, id]);
  if (patch.alias) await db.execute('INSERT OR IGNORE INTO aliases(alias, instrument_id, confirmed) VALUES($1, NULL, 0)', [patch.alias]);
  await db.persist?.();
}

export async function deleteTx(db: Db, id: number) {
  await db.execute('DELETE FROM transactions WHERE id = $1', [id]);
  await db.persist?.();
}

export interface InstrumentInput { symbol: string; name?: string | null; isin?: string | null; exchange?: string | null; mic?: string | null; currency?: string | null; fund_currency?: string | null; type?: string | null }

export async function linkAlias(db: Db, alias: string, inst: InstrumentInput): Promise<number> {
  await db.execute(
    `INSERT INTO instruments(symbol, name, isin, exchange, mic, currency, fund_currency, type) VALUES($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT(symbol) DO UPDATE SET name = COALESCE(excluded.name, name), isin = COALESCE(excluded.isin, isin), exchange = COALESCE(excluded.exchange, exchange),
       mic = COALESCE(excluded.mic, mic), currency = COALESCE(excluded.currency, currency), fund_currency = COALESCE(excluded.fund_currency, fund_currency), type = COALESCE(excluded.type, type)`,
    [inst.symbol.trim().toUpperCase(), inst.name ?? null, inst.isin ?? null, inst.exchange ?? null, inst.mic ?? null, inst.currency ?? null, inst.fund_currency ?? null, inst.type ?? null]);
  const [{ id }] = await db.select<{ id: number }>('SELECT id FROM instruments WHERE symbol = $1', [inst.symbol.trim().toUpperCase()]);
  await db.execute('INSERT INTO aliases(alias, instrument_id, confirmed) VALUES($1, $2, 1) ON CONFLICT(alias) DO UPDATE SET instrument_id = excluded.instrument_id, confirmed = 1', [alias, id]);
  await db.persist?.();
  return id;
}

export async function unlinkAlias(db: Db, alias: string) {
  await db.execute('UPDATE aliases SET instrument_id = NULL, confirmed = 0 WHERE alias = $1', [alias]);
  await db.persist?.();
}

export async function updateInstrument(db: Db, id: number, patch: Partial<Instrument>) {
  for (const [k, v] of Object.entries(patch)) if (k !== 'id') await db.execute(`UPDATE instruments SET ${k} = $1 WHERE id = $2`, [v, id]);
  await db.persist?.();
}

export async function loadPrices(db: Db, symbol: string): Promise<Series> {
  const r = await db.select<{ date: string; close: number }>('SELECT date, close FROM prices WHERE symbol = $1 ORDER BY date', [symbol]);
  return r.map((x) => [x.date, x.close]);
}

export async function savePrices(db: Db, symbol: string, series: Series, meta: { currency?: string | null; exchange?: string | null; name?: string | null }) {
  for (let i = 0; i < series.length; i += 250) {
    const part = series.slice(i, i + 250);
    await db.execute(`INSERT OR REPLACE INTO prices(symbol, date, close) VALUES${part.map((_, k) => `($${k * 3 + 1}, $${k * 3 + 2}, $${k * 3 + 3})`).join(', ')}`,
      part.flatMap(([d, c]) => [symbol, d, c]));
  }
  await db.execute(
    `INSERT INTO price_meta(symbol, currency, exchange, name, history_fetched) VALUES($1, $2, $3, $4, $5)
     ON CONFLICT(symbol) DO UPDATE SET currency = COALESCE(excluded.currency, currency), exchange = COALESCE(excluded.exchange, exchange), name = COALESCE(excluded.name, name), history_fetched = excluded.history_fetched`,
    [symbol, meta.currency ?? null, meta.exchange ?? null, meta.name ?? null, now()]);
  await db.persist?.();
}

export async function saveSplits(db: Db, symbol: string, splits: { date: string; ratio: number }[]) {
  for (const s of splits) await db.execute('INSERT OR REPLACE INTO splits(symbol, date, ratio) VALUES($1, $2, $3)', [symbol, s.date, s.ratio]);
}

export async function loadSplits(db: Db): Promise<Record<string, Record<string, number>>> {
  const out: Record<string, Record<string, number>> = {};
  for (const r of await db.select<{ symbol: string; date: string; ratio: number }>('SELECT * FROM splits')) (out[r.symbol] ||= {})[r.date] = r.ratio;
  return out;
}

export interface PriceMeta { symbol: string; currency: string | null; exchange: string | null; name: string | null; last_price: number | null; prev_close: number | null; last_time: number | null; source: string | null; history_fetched: string | null }

export async function getMeta(db: Db, symbol: string): Promise<PriceMeta | null> {
  const [m] = await db.select<PriceMeta>('SELECT * FROM price_meta WHERE symbol = $1', [symbol]);
  return m || null;
}

export async function saveQuoteMeta(db: Db, symbol: string, q: { price: number | null; prevClose: number | null; time: number | null; source: string; currency?: string | null; exchange?: string | null; name?: string | null }) {
  await db.execute(
    `INSERT INTO price_meta(symbol, currency, exchange, name, last_price, prev_close, last_time, source) VALUES($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT(symbol) DO UPDATE SET currency = COALESCE(excluded.currency, currency), exchange = COALESCE(excluded.exchange, exchange), name = COALESCE(excluded.name, name),
       last_price = excluded.last_price, prev_close = excluded.prev_close, last_time = excluded.last_time, source = excluded.source`,
    [symbol, q.currency ?? null, q.exchange ?? null, q.name ?? null, q.price, q.prevClose, q.time, q.source]);
}

export async function setTer(db: Db, id: number, ter: number | null) {
  await db.execute('UPDATE instruments SET ter = $1 WHERE id = $2', [ter, id]);
  await db.persist?.();
}
