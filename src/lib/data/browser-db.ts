// Database nel browser (sql.js): usato per l'anteprima web e la demo, salvato in localStorage.
import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { migrate, type Db } from './db';

const KEY = 'marea-db';

export async function openBrowserDb(): Promise<Db> {
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  let saved: Uint8Array | null = null;
  try {
    const b64 = localStorage.getItem(KEY);
    if (b64) saved = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  } catch { /* storage non disponibile */ }
  const sql = new SQL.Database(saved || undefined);
  const conv = (q: string) => q.replace(/\$\d+/g, '?');
  let timer: ReturnType<typeof setTimeout> | null = null;
  const persist = async () => {
    try {
      const bytes = sql.export();
      let s = '';
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      localStorage.setItem(KEY, btoa(s));
    } catch { /* quota superata: resta in memoria */ }
  };
  const db: Db = {
    execute: async (q, p = []) => {
      sql.run(conv(q), p as never);
      const id = sql.exec('SELECT last_insert_rowid() AS id')[0]?.values[0][0] as number;
      const n = sql.getRowsModified();
      if (timer) clearTimeout(timer);
      timer = setTimeout(persist, 300);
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
  };
  await migrate(db);
  return db;
}

export function resetBrowserDb() { try { localStorage.removeItem(KEY); } catch { /* */ } }
