// Flusso completo dell'archivio cifrato con file simulati: cifra, sblocca, scrive, riapre, decifra in chiaro.
import { describe, expect, it, vi } from 'vitest';
import path from 'node:path';
import initSqlJs from 'sql.js';

const files = new Map<string, Uint8Array | string>();
vi.mock('sql.js/dist/sql-wasm.wasm?url', () => ({ default: path.resolve('node_modules/sql.js/dist/sql-wasm.wasm') }));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (cmd: string, args?: unknown) => {
    switch (cmd) {
      case 'plain_db_read': return (files.get('plain') as Uint8Array).slice().buffer;
      case 'vault_write_data': files.set('data', (args as Uint8Array).slice()); return;
      case 'vault_read_data': return (files.get('data') as Uint8Array).slice().buffer;
      case 'vault_write_header': files.set('header', (args as { header: string }).header); return;
      case 'vault_header': return files.get('header');
      case 'vault_exists': return files.has('header');
      case 'plain_db_remove': files.delete('plain'); return 1;
      case 'plain_db_write': files.set('plain', (args as Uint8Array).slice()); return;
      case 'vault_remove': files.delete('header'); files.delete('data'); return;
      default: throw new Error('comando non previsto ' + cmd);
    }
  },
}));

describe('archivio cifrato', () => {
  it('cifra un database esistente, lo sblocca, salva e torna in chiaro', async () => {
    const SQL = await initSqlJs({ locateFile: () => path.resolve('node_modules/sql.js/dist/sql-wasm.wasm') });
    const d = new SQL.Database();
    d.run('CREATE TABLE settings(key TEXT PRIMARY KEY, value TEXT); INSERT INTO settings VALUES (\'segreto\', \'42\'); PRAGMA user_version = 0;');
    files.set('plain', d.export());

    const v = await import('../src/lib/data/vault');
    const code = await v.createVault('Marco', 'password-lunga-1', true);
    expect(files.has('plain')).toBe(false);
    const data = files.get('data') as Uint8Array;
    expect(new TextDecoder().decode(data).includes('segreto')).toBe(false);

    const h = await v.readHeader();
    await expect(v.unlockPassword(h, 'marco', 'sbagliata', '')).rejects.toMatchObject({ code: 'credentials' });
    const dek = await v.unlockPassword(h, 'marco', 'password-lunga-1', '');
    const db = await v.openVaultDb(dek, h);
    expect((await db.select<{ value: string }>("SELECT value FROM settings WHERE key = 'segreto'"))[0].value).toBe('42');
    await db.execute('INSERT INTO settings(key, value) VALUES ($1, $2)', ['nuovo', 'sì']);
    await db.persist!();

    // riapertura con il codice di recupero
    const dek2 = await v.unlockRecovery(h, code.toLowerCase());
    const db2 = await v.openVaultDb(dek2, h);
    expect((await db2.select<{ value: string }>("SELECT value FROM settings WHERE key = 'nuovo'"))[0].value).toBe('sì');

    // TOTP: senza codice giusto non si apre
    const { rand, totp } = await import('../src/lib/core/vaultcrypto');
    const secret = rand(20);
    await v.enableTotp(secret, await totp(secret));
    const h2 = await v.readHeader();
    await expect(v.unlockPassword(h2, 'Marco', 'password-lunga-1', '000000')).rejects.toMatchObject({ code: 'totp' });
    await v.unlockPassword(h2, 'Marco', 'password-lunga-1', await totp(secret));

    await v.disableVault(db2);
    expect(files.has('header')).toBe(false);
    const back = new SQL.Database(files.get('plain') as Uint8Array);
    expect(back.exec("SELECT value FROM settings WHERE key = 'nuovo'")[0].values[0][0]).toBe('sì');
  });
});
