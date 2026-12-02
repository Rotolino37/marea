// Database in memoria (sql.js) salvato cifrato altrove: file locale (archivio desktop) o server.
import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { migrate, type Db } from './db';

export const loadSqlJs = () => initSqlJs({ locateFile: () => wasmUrl });

/** save riceve il database esportato; i salvataggi sono in coda e mai sovrapposti. */
export function makeSqlJsDb(sql: import('sql.js').Database, save: (bytes: Uint8Array) => Promise<void>, onError?: (e: unknown) => void): Db & { persist(): Promise<void>; exportBytes(): Uint8Array; dirty(): boolean } {
  const conv = (q: string) => q.replace(/\$\d+/g, '?');
  let timer: ReturnType<typeof setTimeout> | null = null;
  let chain: Promise<void> = Promise.resolve();
  let dirty = false;
  const persist = () => {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!dirty) return chain;
    dirty = false;
    chain = chain.then(() => save(sql.export())).catch((e) => { dirty = true; console.error('salvataggio cifrato non riuscito', e); onError?.(e); });
    return chain;
  };
  return {
    execute: async (q, p = []) => {
      sql.run(conv(q), p as never);
      const id = sql.exec('SELECT last_insert_rowid() AS id')[0]?.values[0][0] as number;
      const n = sql.getRowsModified();
      if (!/^\s*(select|pragma\s+\w+\s*$)/i.test(q)) { dirty = true; if (timer) clearTimeout(timer); timer = setTimeout(persist, 600); }
      return { lastInsertId: id, rowsAffected: n };
    },
    select: async <T,>(q: string, p: unknown[] = []) => {
      const st = sql.prepare(conv(q));
      st.bind(p as never);
      const out: T[] = [];
      while (st.step()) out.push(st.getAsObject() as T);
      st.free();
      return out;
    },
    persist,
    exportBytes: () => sql.export(),
    dirty: () => dirty || !!timer,
  };
}

export async function openSqlJs(bytes: Uint8Array | null, save: (bytes: Uint8Array) => Promise<void>, onError?: (e: unknown) => void) {
  const SQL = await loadSqlJs();
  const db = makeSqlJsDb(new SQL.Database(bytes && bytes.length ? bytes : undefined), save, onError);
  await migrate(db);
  return db;
}
