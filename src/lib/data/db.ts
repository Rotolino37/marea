// Accesso al database SQLite: plugin SQL di Tauri nell'app, sql.js nel browser (anteprima e demo).
export interface Db {
  execute(sql: string, params?: unknown[]): Promise<{ lastInsertId?: number; rowsAffected: number }>;
  select<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  persist?(): Promise<void>;
  close?(): Promise<void>;
}

export const isTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

/** Migrazioni in ordine. Non modificare quelle già pubblicate: aggiungerne di nuove. */
export const MIGRATIONS: string[] = [
  `CREATE TABLE IF NOT EXISTS accounts(id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, currency TEXT NOT NULL DEFAULT 'EUR', created TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS imports(id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL, filename TEXT, format TEXT, at TEXT NOT NULL, rows_total INTEGER, rows_new INTEGER, rows_dup INTEGER);
   CREATE TABLE IF NOT EXISTS transactions(
     id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL, import_id INTEGER, date TEXT NOT NULL, value_date TEXT,
     amount REAL NOT NULL, currency TEXT NOT NULL DEFAULT 'EUR', description TEXT, full_desc TEXT, kind TEXT NOT NULL,
     alias TEXT, isin TEXT, exchange TEXT, quantity REAL, price REAL, fee REAL, tax REAL, ord INTEGER NOT NULL, fingerprint TEXT UNIQUE NOT NULL);
   CREATE INDEX IF NOT EXISTS tx_date ON transactions(date);
   CREATE TABLE IF NOT EXISTS instruments(id INTEGER PRIMARY KEY, symbol TEXT UNIQUE NOT NULL, name TEXT, isin TEXT, exchange TEXT, mic TEXT,
     currency TEXT, fund_currency TEXT, type TEXT, manual_price REAL, manual_ts TEXT);
   CREATE TABLE IF NOT EXISTS aliases(alias TEXT PRIMARY KEY, instrument_id INTEGER, confirmed INTEGER NOT NULL DEFAULT 0);
   CREATE TABLE IF NOT EXISTS profiles(signature TEXT PRIMARY KEY, name TEXT, format TEXT, mapping TEXT, rules TEXT, updated TEXT);
   CREATE TABLE IF NOT EXISTS prices(symbol TEXT NOT NULL, date TEXT NOT NULL, close REAL NOT NULL, PRIMARY KEY(symbol, date));
   CREATE TABLE IF NOT EXISTS price_meta(symbol TEXT PRIMARY KEY, currency TEXT, exchange TEXT, name TEXT, last_price REAL, prev_close REAL, last_time INTEGER, source TEXT, history_fetched TEXT);
   CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);`,
  // 2: frazionamenti azionari (split) per correggere le quantità
  `CREATE TABLE IF NOT EXISTS splits(symbol TEXT NOT NULL, date TEXT NOT NULL, ratio REAL NOT NULL, PRIMARY KEY(symbol, date));`,
  // 3: costo annuo del fondo (TER, %)
  `ALTER TABLE instruments ADD COLUMN ter REAL;`,
];

export async function migrate(db: Db, beforeMigrate?: (from: number, to: number) => Promise<void>): Promise<void> {
  const [{ user_version: v }] = await db.select<{ user_version: number }>('PRAGMA user_version');
  if (v >= MIGRATIONS.length) return;
  if (v > 0 && beforeMigrate) await beforeMigrate(v, MIGRATIONS.length);
  for (let i = v; i < MIGRATIONS.length; i++) {
    for (const stmt of MIGRATIONS[i].split(/;\s*\n/).map((s) => s.trim()).filter(Boolean)) await db.execute(stmt);
    await db.execute(`PRAGMA user_version = ${i + 1}`);
  }
}

let current: Db | null = null;

/** Database già aperto altrove (archivio cifrato sbloccato). */
export function useDb(db: Db) { current = db; }

export async function openDb(): Promise<Db> {
  if (current) return current;
  if (isTauri()) {
    const { openTauriDb } = await import('./tauri-db');
    current = await openTauriDb();
  } else {
    const { openBrowserDb } = await import('./browser-db');
    current = await openBrowserDb();
  }
  return current;
}
