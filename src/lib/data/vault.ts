// Archivio cifrato: intestazione (vault.json) con le chiavi avvolte, dati in marea.db.enc.
// Il database vive solo in memoria (sql.js) e su disco esiste solo cifrato.
import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { invoke } from '@tauri-apps/api/core';
import { migrate, type Db } from './db';
import { tk } from '../i18n/index.svelte';
import {
  b64, decryptData, encryptData, newRecoveryCode, normalizeRecovery, openWithDek, pkce, rand, sealWithDek, unb64, unwrapKey, verifyTotp, wrapKey,
} from '../core/vaultcrypto';

type Wrapped = { salt: string; iter: number; iv: string; ct: string };
export interface OidcConfig { issuer: string; client_id: string; client_secret?: string; port: number; scopes?: string; sub: string; label: string; blob: string }
export interface VaultHeader {
  v: 1; user: string; created: string;
  pw: Wrapped; rec: Wrapped;
  totp?: { iv: string; ct: string };
  hello?: string;
  oidc?: OidcConfig;
}

export class VaultError extends Error { constructor(public code: 'credentials' | 'totp' | 'recovery' | 'cancelled' | 'other', msg: string) { super(msg); } }

let session: { dek: Uint8Array; header: VaultHeader } | null = null;
export const unlocked = () => !!session;
export const header = () => session?.header ?? null;

export async function vaultExists(): Promise<boolean> { try { return await invoke<boolean>('vault_exists'); } catch { return false; } }
export async function readHeader(): Promise<VaultHeader> { return JSON.parse(await invoke<string>('vault_header')); }
async function writeHeader(h: VaultHeader) { await invoke('vault_write_header', { header: JSON.stringify(h, null, 1) }); if (session) session.header = h; }
const writeData = (bytes: Uint8Array) => invoke('vault_write_data', bytes, { headers: { 'Content-Type': 'application/octet-stream' } });
const readData = async () => new Uint8Array(await invoke<ArrayBuffer>('vault_read_data'));

// ---------- sblocco ----------
export async function unlockPassword(h: VaultHeader, user: string, pass: string, code: string): Promise<Uint8Array> {
  const dek = user.trim().toLowerCase() === h.user.toLowerCase() ? await unwrapKey(h.pw, pass) : null;
  if (!dek) throw new VaultError('credentials', tk('Nome utente o password non corretti.'));
  if (h.totp) {
    const secret = await openWithDek(dek, h.totp);
    if (!(await verifyTotp(secret, code))) throw new VaultError('totp', tk('Codice di verifica non valido.'));
  }
  return dek;
}

export async function unlockRecovery(h: VaultHeader, code: string): Promise<Uint8Array> {
  const dek = await unwrapKey(h.rec, normalizeRecovery(code));
  if (!dek) throw new VaultError('recovery', tk('Codice di recupero non valido.'));
  return dek;
}

export async function unlockHello(h: VaultHeader, message: string): Promise<Uint8Array> {
  if (!h.hello) throw new VaultError('other', tk('Windows Hello non configurato.'));
  try { return unb64(await invoke<string>('hello_unlock', { blob: h.hello, message })); }
  catch (e) { throw new VaultError('cancelled', String(e)); }
}

const oidcParams = async (o: Omit<OidcConfig, 'sub' | 'label' | 'blob'>) => ({ issuer: o.issuer, client_id: o.client_id, client_secret: o.client_secret || null, port: o.port, scopes: o.scopes || null, ...(await pkce()) });

export async function unlockOidc(h: VaultHeader): Promise<Uint8Array> {
  if (!h.oidc) throw new VaultError('other', tk('Accesso OIDC non configurato.'));
  try { return unb64(await invoke<string>('oidc_unlock', { p: await oidcParams(h.oidc), sub: h.oidc.sub, blob: h.oidc.blob })); }
  catch (e) { throw new VaultError('cancelled', String(e)); }
}

// ---------- database in memoria ----------
export async function openVaultDb(dek: Uint8Array, h: VaultHeader): Promise<Db> {
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  const plain = await decryptData(dek, await readData());
  session = { dek, header: h };
  const sql = new SQL.Database(plain);
  return sqlJsDb(sql, dek);
}

function sqlJsDb(sql: import('sql.js').Database, dek: Uint8Array): Promise<Db> {
  const conv = (q: string) => q.replace(/\$\d+/g, '?');
  let timer: ReturnType<typeof setTimeout> | null = null;
  let chain: Promise<void> = Promise.resolve();
  let dirty = false;
  const persist = () => {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!dirty) return chain;
    dirty = false;
    // scritture in coda: mai due salvataggi contemporanei
    chain = chain.then(async () => { await writeData(await encryptData(dek, sql.export())); }).catch((e) => { dirty = true; console.error('salvataggio cifrato non riuscito', e); });
    return chain;
  };
  const db: Db = {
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
  };
  return migrate(db).then(async () => { await persist(); return db; });
}

// ---------- attivazione e disattivazione ----------
/** Cifra il database in chiaro esistente. Restituisce il codice di recupero da mostrare una sola volta. */
export async function createVault(user: string, pass: string, deletePlainBackups: boolean): Promise<string> {
  const plain = new Uint8Array(await invoke<ArrayBuffer>('plain_db_read'));
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  // verifica che il file sia leggibile prima di eliminare qualcosa
  const check = new SQL.Database(plain.length ? plain : undefined);
  const bytes = check.export(); check.close();
  const dek = rand(32);
  const recovery = newRecoveryCode();
  const h: VaultHeader = { v: 1, user: user.trim(), created: new Date().toISOString(), pw: await wrapKey(dek, pass), rec: await wrapKey(dek, normalizeRecovery(recovery), 200_000) };
  await writeData(await encryptData(dek, bytes));
  // rilettura di controllo: se non si decifra, non tocco il database in chiaro
  const back = await decryptData(dek, await readData());
  if (back.length !== bytes.length) throw new Error(tk('verifica della copia cifrata non riuscita'));
  await invoke('vault_write_header', { header: JSON.stringify(h, null, 1) });
  // se il file è ancora aperto, viene eliminato al prossimo avvio (vault_exists)
  try { await invoke('plain_db_remove', { backups: deletePlainBackups }); } catch (e) { console.warn(e); }
  return recovery;
}

/** Torna al database in chiaro (richiede l'archivio sbloccato). */
export async function disableVault(db: Db) {
  await db.persist?.();
  const plain = await decryptData(session!.dek, await readData());
  await invoke('plain_db_write', plain, { headers: { 'Content-Type': 'application/octet-stream' } });
  await invoke('vault_remove');
  session = null;
}

// ---------- gestione degli accessi (archivio sbloccato) ----------
const need = () => { if (!session) throw new Error(tk('archivio bloccato')); return session; };

export async function changePassword(oldPass: string, newPass: string, newUser?: string) {
  const s = need();
  if (!(await unwrapKey(s.header.pw, oldPass))) throw new VaultError('credentials', tk('La password attuale non è corretta.'));
  await writeHeader({ ...s.header, user: (newUser || s.header.user).trim(), pw: await wrapKey(s.dek, newPass) });
}

export async function newRecovery(): Promise<string> {
  const s = need();
  const code = newRecoveryCode();
  await writeHeader({ ...s.header, rec: await wrapKey(s.dek, normalizeRecovery(code), 200_000) });
  return code;
}

export async function enableTotp(secret: Uint8Array, code: string) {
  const s = need();
  if (!(await verifyTotp(secret, code))) throw new VaultError('totp', tk('Codice di verifica non valido.'));
  await writeHeader({ ...s.header, totp: await sealWithDek(s.dek, secret) });
}
export async function disableTotp() { const s = need(); const { totp: _, ...rest } = s.header; await writeHeader(rest as VaultHeader); }

export async function helloAvailable(): Promise<boolean> { try { return await invoke<boolean>('hello_available'); } catch { return false; } }
export async function enableHello(message: string) {
  const s = need();
  const blob = await invoke<string>('hello_enroll', { key: b64(s.dek), message });
  await writeHeader({ ...s.header, hello: blob });
}
export async function disableHello() { const s = need(); const { hello: _, ...rest } = s.header; await writeHeader(rest as VaultHeader); }

export async function testOidc(o: Omit<OidcConfig, 'sub' | 'label' | 'blob'>): Promise<{ sub: string; label: string }> {
  const info = await invoke<{ sub: string; name?: string; preferred_username?: string; email?: string }>('oidc_login', { p: await oidcParams(o) });
  return { sub: info.sub, label: info.preferred_username || info.email || info.name || info.sub };
}
export async function enableOidc(o: Omit<OidcConfig, 'blob'>) {
  const s = need();
  const blob = await invoke<string>('dpapi_protect', { key: b64(s.dek) });
  await writeHeader({ ...s.header, oidc: { ...o, blob } });
}
export async function disableOidc() { const s = need(); const { oidc: _, ...rest } = s.header; await writeHeader(rest as VaultHeader); }
