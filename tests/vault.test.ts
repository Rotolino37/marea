import { describe, expect, it } from 'vitest';
import { base32, decryptData, encryptData, newRecoveryCode, normalizeRecovery, rand, totp, unbase32, unwrapKey, verifyTotp, wrapKey, pkce } from '../src/lib/core/vaultcrypto';

describe('cifratura dell’archivio', () => {
  it('la password giusta restituisce la chiave, quella sbagliata no', async () => {
    const dek = rand(32);
    const w = await wrapKey(dek, 'una password lunga', 1000);
    expect(await unwrapKey(w, 'una password lunga')).toEqual(dek);
    expect(await unwrapKey(w, 'sbagliata')).toBeNull();
  });
  it('dati cifrati e decifrati; manomissione rilevata', async () => {
    const dek = rand(32);
    const plain = new TextEncoder().encode('SQLite format 3\0 dati del portafoglio');
    const blob = await encryptData(dek, plain);
    expect(await decryptData(dek, blob)).toEqual(plain);
    blob[blob.length - 1] ^= 1;
    await expect(decryptData(dek, blob)).rejects.toBeTruthy();
  });
  it('codice di recupero: formato e normalizzazione', () => {
    const c = newRecoveryCode();
    expect(c).toMatch(/^([A-Z2-7]{5}-){7}[A-Z2-7]{5}$/);
    expect(normalizeRecovery(c.toLowerCase().replace(/-/g, ' '))).toBe(c);
    const b = rand(20);
    expect(unbase32(base32(b))).toEqual(b);
  });
  it('TOTP: vettori di prova della RFC 6238 (SHA-1)', async () => {
    const secret = new TextEncoder().encode('12345678901234567890');
    expect(await totp(secret, 59_000, 30, 8)).toBe('94287082');
    expect(await totp(secret, 1111111109_000, 30, 8)).toBe('07081804');
    expect(await totp(secret, 20000000000_000, 30, 8)).toBe('65353130');
    const now = 1_700_000_000_000;
    const code = await totp(secret, now);
    expect(await verifyTotp(secret, code, now + 25_000)).toBe(true);
    expect(await verifyTotp(secret, code, now + 120_000)).toBe(false);
  });
  it('PKCE: verifier e challenge in base64url', async () => {
    const p = await pkce();
    expect(p.verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(p.challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});
