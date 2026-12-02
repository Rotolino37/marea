// Crittografia dell'archivio con WebCrypto: nessuna libreria esterna.
// Chiave dati casuale (AES-256-GCM) avvolta dalla password (PBKDF2-SHA256) e da un codice di recupero.

const enc = new TextEncoder();
const subtle = () => globalThis.crypto.subtle;
export const AAD = enc.encode('marea-vault-v1');
export const PBKDF2_ITER = 600_000;

export const b64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
export const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const b64url = (b: Uint8Array) => b64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const rand = (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(n));

async function kek(secret: string, salt: Uint8Array, iter: number): Promise<CryptoKey> {
  const base = await subtle().importKey('raw', enc.encode(secret.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

const aesKey = (raw: Uint8Array) => subtle().importKey('raw', raw as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt']);

export async function seal(key: CryptoKey, data: Uint8Array): Promise<{ iv: string; ct: string }> {
  const iv = rand(12);
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv: iv as BufferSource, additionalData: AAD as BufferSource }, key, data as BufferSource));
  return { iv: b64(iv), ct: b64(ct) };
}

export async function open(key: CryptoKey, box: { iv: string; ct: string }): Promise<Uint8Array> {
  return new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: unb64(box.iv) as BufferSource, additionalData: AAD as BufferSource }, key, unb64(box.ct) as BufferSource));
}

/** Avvolge la chiave dati con un segreto (password o codice di recupero). */
export async function wrapKey(dek: Uint8Array, secret: string, iter = PBKDF2_ITER) {
  const salt = rand(16);
  return { salt: b64(salt), iter, ...(await seal(await kek(secret, salt, iter), dek)) };
}

/** Restituisce la chiave dati, o null se il segreto è sbagliato. */
export async function unwrapKey(w: { salt: string; iter: number; iv: string; ct: string }, secret: string): Promise<Uint8Array | null> {
  try { return await open(await kek(secret, unb64(w.salt), w.iter), w); } catch { return null; }
}

/** Dati del database: IV di 12 byte seguito dal testo cifrato. */
export async function encryptData(dek: Uint8Array, plain: Uint8Array): Promise<Uint8Array> {
  const iv = rand(12);
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv: iv as BufferSource, additionalData: AAD as BufferSource }, await aesKey(dek), plain as BufferSource));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
  return out;
}

export async function decryptData(dek: Uint8Array, blob: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: blob.subarray(0, 12) as BufferSource, additionalData: AAD as BufferSource }, await aesKey(dek), blob.subarray(12) as BufferSource));
}

export const sealWithDek = async (dek: Uint8Array, data: Uint8Array) => seal(await aesKey(dek), data);
export const openWithDek = async (dek: Uint8Array, box: { iv: string; ct: string }) => open(await aesKey(dek), box);

// ---------- codice di recupero ----------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(b: Uint8Array): string {
  let bits = 0, val = 0, out = '';
  for (const x of b) { val = (val << 8) | x; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
export function unbase32(s: string): Uint8Array {
  const clean = s.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, val = 0; const out: number[] = [];
  for (const c of clean) { val = (val << 5) | B32.indexOf(c); bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return new Uint8Array(out);
}
/** 25 byte casuali in gruppi da 5 caratteri: XXXXX-XXXXX-… (40 caratteri). */
export const newRecoveryCode = () => base32(rand(25)).match(/.{5}/g)!.join('-');
export const normalizeRecovery = (s: string) => s.toUpperCase().replace(/[^A-Z2-7]/g, '').match(/.{1,5}/g)?.join('-') || '';

// ---------- TOTP (RFC 6238, SHA-1, 6 cifre, 30 secondi) ----------
export async function totp(secret: Uint8Array, time = Date.now(), step = 30, digits = 6): Promise<string> {
  const counter = Math.floor(time / 1000 / step);
  const msg = new Uint8Array(8);
  new DataView(msg.buffer).setUint32(4, counter >>> 0);
  new DataView(msg.buffer).setUint32(0, Math.floor(counter / 2 ** 32));
  const key = await subtle().importKey('raw', secret as BufferSource, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const h = new Uint8Array(await subtle().sign('HMAC', key, msg));
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 10 ** digits).padStart(digits, '0');
}

/** Accetta il codice dell'intervallo corrente e di quelli adiacenti (orologi non sincronizzati). */
export async function verifyTotp(secret: Uint8Array, code: string, time = Date.now()): Promise<boolean> {
  const c = code.replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return false;
  for (const d of [0, -1, 1]) if ((await totp(secret, time + d * 30_000)) === c) return true;
  return false;
}

export const totpUri = (secret: Uint8Array, user: string) =>
  `otpauth://totp/${encodeURIComponent('Marea:' + user)}?secret=${base32(secret)}&issuer=Marea&algorithm=SHA1&digits=6&period=30`;

// ---------- PKCE ----------
export async function pkce() {
  const verifier = b64url(rand(32));
  const challenge = b64url(new Uint8Array(await subtle().digest('SHA-256', enc.encode(verifier))));
  return { verifier, challenge, state: b64url(rand(16)), nonce: b64url(rand(16)) };
}
