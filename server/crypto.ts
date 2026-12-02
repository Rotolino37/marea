// Primitive crittografiche del server: solo node:crypto, nessuna dipendenza esterna.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';

export const random = (n: number) => randomBytes(n);
export const sha256 = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');
export const hmac = (key: Buffer, s: string) => createHmac('sha256', key).update(s).digest();

/** Confronto a tempo costante fra stringhe (anche di lunghezza diversa). */
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(sha256(a), 'hex'), y = Buffer.from(sha256(b), 'hex');
  return timingSafeEqual(x, y) && a.length === b.length;
}

// ---------- AES-256-GCM per i file su disco ----------
const MAGIC = Buffer.from('MAREA1');

export function seal(key: Buffer, plain: Buffer, aad: string): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([MAGIC, iv, c.getAuthTag(), ct]);
}

export function open(key: Buffer, blob: Buffer, aad: string): Buffer {
  if (blob.length < 34 || !blob.subarray(0, 6).equals(MAGIC)) throw new Error('file cifrato non riconosciuto');
  const iv = blob.subarray(6, 18), tag = blob.subarray(18, 34);
  const d = createDecipheriv('aes-256-gcm', key, iv);
  d.setAAD(Buffer.from(aad));
  d.setAuthTag(tag);
  return Buffer.concat([d.update(blob.subarray(34)), d.final()]);
}

// ---------- verificatore della chiave di accesso ----------
// Il browser non invia mai la password: invia una chiave derivata (PBKDF2 600k + HKDF).
// Qui la si conserva solo come hash scrypt, così un furto del disco non permette l'accesso.
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const scrypt = (pw: Buffer, salt: Buffer) => new Promise<Buffer>((ok, ko) => scryptCb(pw, salt, 32, SCRYPT, (e, k) => (e ? ko(e) : ok(k))));

export interface Verifier { salt: string; hash: string }

export async function makeVerifier(secretB64: string): Promise<Verifier> {
  const salt = randomBytes(16);
  return { salt: salt.toString('base64'), hash: (await scrypt(Buffer.from(secretB64, 'base64'), salt)).toString('base64') };
}

export async function checkVerifier(v: Verifier | undefined, secretB64: string): Promise<boolean> {
  // con verificatore assente calcola comunque l'hash: stesso tempo di risposta
  const salt = v ? Buffer.from(v.salt, 'base64') : randomBytes(16);
  const got = await scrypt(Buffer.from(String(secretB64 || ''), 'base64'), salt);
  const want = v ? Buffer.from(v.hash, 'base64') : randomBytes(32);
  return timingSafeEqual(got, want) && !!v;
}

// ---------- TOTP (RFC 6238: SHA-1, 6 cifre, 30 s) ----------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(b: Buffer): string {
  let bits = 0, val = 0, out = '';
  for (const x of b) { val = (val << 8) | x; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
export function unbase32(s: string): Buffer {
  const clean = s.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, val = 0; const out: number[] = [];
  for (const c of clean) { val = (val << 5) | B32.indexOf(c); bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}

export function totpAt(secretB32: string, step: number): string {
  const msg = Buffer.alloc(8);
  msg.writeUInt32BE(Math.floor(step / 2 ** 32), 0);
  msg.writeUInt32BE(step >>> 0, 4);
  const h = createHmac('sha1', unbase32(secretB32)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1e6).padStart(6, '0');
}

/** Restituisce l'intervallo accettato, o null. Accetta ±1 intervallo; mai uno già usato (no replay). */
export function checkTotp(secretB32: string, code: unknown, lastStep = -1, now = Date.now()): number | null {
  const c = String(code ?? '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return null;
  const cur = Math.floor(now / 30_000);
  for (const s of [cur, cur - 1, cur + 1]) if (s > lastStep && safeEqual(totpAt(secretB32, s), c)) return s;
  return null;
}

export const newTotpSecret = () => base32(randomBytes(20));
export const otpauth = (secret: string, label: string) =>
  `otpauth://totp/${encodeURIComponent('Marea:' + label)}?secret=${secret}&issuer=Marea&algorithm=SHA1&digits=6&period=30`;

/** Token leggibile per il file di configurazione iniziale: 120 bit, gruppi da 6. */
export const setupToken = () => base32(randomBytes(15)).match(/.{6}/g)!.join('-');
export const urlToken = () => randomBytes(32).toString('base64url');
