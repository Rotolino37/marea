import Database from '@tauri-apps/plugin-sql';
import { invoke } from '@tauri-apps/api/core';
import { migrate, type Db } from './db';

export async function openTauriDb(): Promise<Db> {
  const sql = await Database.load('sqlite:marea.db');
  const db: Db = {
    execute: async (q, p = []) => {
      const r = await sql.execute(q, p);
      return { lastInsertId: r.lastInsertId as number | undefined, rowsAffected: r.rowsAffected };
    },
    select: (q, p = []) => sql.select(q, p),
    close: async () => { await sql.close(); },
  };
  await db.execute('PRAGMA foreign_keys = ON');
  // copia di sicurezza prima di ogni aggiornamento dello schema
  await migrate(db, async (from, to) => { await invoke('backup_db', { tag: `schema-v${from}-to-v${to}` }); });
  return db;
}
