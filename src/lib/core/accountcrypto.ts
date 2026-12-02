// Chiavi degli account sul server, calcolate nel browser.
// Dalla password (PBKDF2-SHA256) si ricavano con HKDF due chiavi indipendenti:
//  - "auth": inviata al server per l'accesso (il server ne conserva solo un hash scrypt)
//  - "kek": resta nel browser e apre la chiave dati del portafoglio
// Il server non riceve mai né la password né la chiave dati: i portafogli sono illeggibili per chi gestisce il server.
import { b64, normalizeRecovery, newRecoveryCode, rand, unb64 } from './vaultcrypto';

const enc = new TextEncoder();
/** frasi tradotte da chi le mostra */
const tk = (s: string) => s;
const subtle = () => globalThis.crypto.subtle;
const AAD = enc.encode('marea-account-v1');

export const ACCOUNT_ITER = 600_000;
export const RECOVERY_ITER = 200_000;
export interface Kdf { salt: string; iter: number }
export interface Box { iv: string; ct: string }
/** Intestazione del portafoglio sul server: chiave dati avvolta dalla password e dal codice di recupero. */
export interface ServerHeader { v: 2; created: string; pw: Box; rec: Box }

export const newKdf = (iter = ACCOUNT_ITER): Kdf => ({ salt: b64(rand(16)), iter });

export async function derive(secret: string, kdf: Kdf): Promise<{ auth: string; kek: CryptoKey }> {
  if (!globalThis.crypto?.subtle) throw new Error(tk('Il browser non permette la crittografia su questa pagina: apri Marea con https://.'));
  const base = await subtle().importKey('raw', enc.encode(secret.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await subtle().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(kdf.salt) as BufferSource, iterations: kdf.iter }, base, 256);
  const hk = await subtle().importKey('raw', bits, 'HKDF', false, ['deriveBits', 'deriveKey']);
  const salt = new Uint8Array(0);
  const auth = new Uint8Array(await subtle().deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode('marea-auth') }, hk, 256));
  const kek = await subtle().deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode('marea-kek') }, hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return { auth: b64(auth), kek };
}

export async function sealKey(kek: CryptoKey, dek: Uint8Array): Promise<Box> {
  const iv = rand(12);
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv: iv as BufferSource, additionalData: AAD as BufferSource }, kek, dek as BufferSource));
  return { iv: b64(iv), ct: b64(ct) };
}

export async function openKey(kek: CryptoKey, box: Box): Promise<Uint8Array | null> {
  try { return new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: unb64(box.iv) as BufferSource, additionalData: AAD as BufferSource }, kek, unb64(box.ct) as BufferSource)); }
  catch { return null; }
}

/** Nuovo account utente: chiave dati casuale, password e codice di recupero. */
export async function newAccount(password: string) {
  const dek = rand(32);
  const kdf = newKdf();
  const pw = await derive(password, kdf);
  const recovery = newRecoveryCode();
  const recKdf = newKdf(RECOVERY_ITER);
  const rc = await derive(normalizeRecovery(recovery), recKdf);
  const header: ServerHeader = { v: 2, created: new Date().toISOString(), pw: await sealKey(pw.kek, dek), rec: await sealKey(rc.kek, dek) };
  return { dek, kdf, authKey: pw.auth, rec: { kdf: recKdf, auth: rc.auth }, header, recovery };
}

/** Nuova password con la chiave dati già aperta. */
export async function rewrapPassword(dek: Uint8Array, header: ServerHeader, password: string) {
  const kdf = newKdf();
  const d = await derive(password, kdf);
  return { kdf, authKey: d.auth, header: { ...header, pw: await sealKey(d.kek, dek) } as ServerHeader };
}

/** Nuovo codice di recupero con la chiave dati già aperta. */
export async function rewrapRecovery(dek: Uint8Array, header: ServerHeader) {
  const recovery = newRecoveryCode();
  const kdf = newKdf(RECOVERY_ITER);
  const d = await derive(normalizeRecovery(recovery), kdf);
  return { recovery, rec: { kdf, auth: d.auth }, header: { ...header, rec: await sealKey(d.kek, dek) } as ServerHeader };
}

/** Controllo di robustezza: lunghezza minima e niente password banali. */
export function passwordProblem(p: string, user = ''): string | null {
  if (p.length < 12) return tk('La password deve avere almeno 12 caratteri.');
  if (/^(.)\1+$/.test(p) || /^(?:0123456789|1234567890|password|qwerty)/i.test(p)) return tk('Password troppo prevedibile.');
  if (user && p.toLowerCase().includes(user.toLowerCase())) return tk('La password non deve contenere il nome utente.');
  return null;
}
