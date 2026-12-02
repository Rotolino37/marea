// Portafoglio sul server: cifrato e decifrato solo nel browser (AES-256-GCM con la chiave dati dell'utente).
import { api, ApiError } from '../platform';
import { decryptData, encryptData } from '../core/vaultcrypto';
import type { ServerHeader } from '../core/accountcrypto';
import { loadSqlJs, openSqlJs } from './sqljs';
import { tk } from '../i18n/index.svelte';
import type { Db } from './db';

export interface ServerSession { dek: Uint8Array; header: ServerHeader; version: number }
let session: ServerSession | null = null;
export const serverSession = () => session;
export const setServerHeader = (h: ServerHeader) => { if (session) session.header = h; };

export type SaveProblem = 'auth' | 'conflict' | 'other';

async function download(): Promise<Uint8Array | null> {
  const r = await fetch('/api/vault/data', { credentials: 'same-origin', cache: 'no-store' });
  if (r.status === 204) return null;
  if (!r.ok) throw new ApiError(tk('Portafoglio non disponibile.'), r.status);
  return new Uint8Array(await r.arrayBuffer());
}

/** Apre il portafoglio dell'utente (o ne crea uno vuoto al primo accesso). */
export async function openServerDb(dek: Uint8Array, header: ServerHeader, version: number, onProblem: (p: SaveProblem, e: unknown) => void): Promise<Db & { persist(): Promise<void>; exportBytes(): Uint8Array; dirty(): boolean }> {
  session = { dek, header, version };
  const blob = await download();
  const plain = blob ? await decryptData(dek, blob) : null;
  const save = async (bytes: Uint8Array) => {
    const body = await encryptData(dek, bytes);
    try {
      const r = await api<{ version: number }>('/api/vault/data', { method: 'PUT', raw: body as BodyInit, headers: { 'Content-Type': 'application/octet-stream', 'If-Match': `"${session!.version}"` } });
      session!.version = r.version;
    } catch (e) {
      const err = e as ApiError;
      onProblem(err.status === 401 ? 'auth' : err.code === 'conflict' ? 'conflict' : 'other', e);
      throw e;
    }
  };
  const db = await openSqlJs(plain, save);
  await db.persist();
  return db;
}

/** Sostituisce il portafoglio con un file .db di Marea (per esempio salvato dall'app desktop). */
export async function checkDbFile(bytes: Uint8Array): Promise<void> {
  const head = new TextDecoder().decode(bytes.subarray(0, 15));
  if (head !== 'SQLite format 3') throw new Error(tk('Il file non è un database di Marea.'));
  const SQL = await loadSqlJs();
  const d = new SQL.Database(bytes);
  try {
    const t = d.exec("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('transactions','accounts','settings')");
    if ((t[0]?.values.length || 0) < 3) throw new Error(tk('Il file non è un database di Marea.'));
  } finally { d.close(); }
}

/** Forza il salvataggio sulla versione attuale del server (dopo un conflitto scelto dall'utente). */
export async function adoptServerVersion() {
  const r = await api<{ version: number }>('/api/vault');
  if (session) session.version = r.version;
}

export async function replaceServerDb(bytes: Uint8Array) {
  if (!session) throw new Error(tk('archivio bloccato'));
  await checkDbFile(bytes);
  const body = await encryptData(session.dek, bytes);
  const r = await api<{ version: number }>('/api/vault/data', { method: 'PUT', raw: body as BodyInit, headers: { 'Content-Type': 'application/octet-stream', 'If-Match': `"${session.version}"` } });
  session.version = r.version;
}
