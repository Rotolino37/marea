// Accesso alla versione server: configurazione iniziale, login con TOTP, inviti, recupero, sblocco dopo il ricaricamento.
import { api, ApiError } from '../platform';
import { derive, newAccount, openKey, rewrapPassword, rewrapRecovery, type Kdf, type ServerHeader } from '../core/accountcrypto';
import { normalizeRecovery } from '../core/vaultcrypto';
import { serverSession, setServerHeader } from '../data/server-vault';
import { tk } from '../i18n/index.svelte';

export interface Status { version: string; setup: boolean; session: null | { username: string; role: 'admin' | 'user'; idleMin: number }; allowCustomFeeds: boolean }
export interface Enroll { ticket: string; secret: string; otpauth: string }
export interface Opened { role: 'admin' | 'user'; username: string; dek?: Uint8Array; header?: ServerHeader; version?: number }

class Access {
  status = $state<Status | null>(null);
  /** sessione scaduta durante l'uso: si accede di nuovo senza perdere i dati in memoria */
  reauth = $state(false);
  /** conflitti di salvataggio (contatore: ogni nuovo conflitto riapre l'avviso) */
  conflict = $state(0);

  async refresh() { this.status = await api<Status>('/api/status'); return this.status; }

  /** Dopo l'accesso: per un utente apre la chiave dati con la password (resta solo in memoria). */
  private async open(username: string, role: 'admin' | 'user', kek: CryptoKey | null): Promise<Opened> {
    if (role === 'admin') return { role, username };
    const v = await api<{ header: ServerHeader | null; version: number }>('/api/vault');
    if (!v.header || !kek) throw new Error(tk('Portafoglio non trovato sul server.'));
    const dek = await openKey(kek, v.header.pw);
    if (!dek) throw new Error(tk('La chiave del portafoglio non si apre con questa password.'));
    return { role, username, dek, header: v.header, version: v.version };
  }

  async login(username: string, password: string, code: string): Promise<Opened> {
    const user = username.trim().toLowerCase();
    const { kdf } = await api<{ kdf: Kdf }>('/api/prelogin', { body: { username: user } });
    const d = await derive(password, kdf);
    const r = await api<{ username: string; role: 'admin' | 'user' }>('/api/login', { body: { username: user, authKey: d.auth, code: code.replace(/\s/g, '') } });
    return this.open(r.username, r.role, d.kek);
  }

  /** Pagina ricaricata con la sessione ancora attiva: basta la password. */
  async unlock(password: string): Promise<Opened> {
    const s = this.status!.session!;
    const { kdf } = await api<{ kdf: Kdf }>('/api/prelogin', { body: { username: s.username } });
    const d = await derive(password, kdf);
    await api('/api/unlock', { body: { authKey: d.auth } });
    return this.open(s.username, s.role, d.kek);
  }

  async logout() { await api('/api/logout', { method: 'POST', body: {} }).catch(() => {}); }

  // ----- prima configurazione -----
  setupStart(token: string, username: string) { return api<Enroll>('/api/setup/start', { body: { token, username } }); }
  async setupFinish(token: string, ticket: string, password: string, code: string) {
    const kdf = (await import('../core/accountcrypto')).newKdf();
    const d = await derive(password, kdf);
    return api<{ username: string; role: 'admin' }>('/api/setup/finish', { body: { token, ticket, kdf, authKey: d.auth, code: code.replace(/\s/g, '') } });
  }

  // ----- inviti -----
  inviteInfo(token: string) { return api<{ kind: 'invite' | 'reenroll'; username: string; kdf: Kdf | null; expires: number }>('/api/invite/info', { body: { token } }); }
  async inviteStart(token: string, kind: 'invite' | 'reenroll', password?: string, kdf?: Kdf | null) {
    const body: Record<string, unknown> = { token };
    if (kind === 'reenroll') body.authKey = (await derive(password || '', kdf!)).auth;
    return api<Enroll>('/api/invite/start', { body });
  }
  /** Nuovo utente: crea qui la chiave dati e il codice di recupero. Restituisce il codice da mostrare una volta. */
  async inviteFinish(token: string, ticket: string, code: string, password?: string): Promise<{ opened: Opened; recovery?: string }> {
    const c = code.replace(/\s/g, '');
    if (!password) {
      const r = await api<{ username: string; role: 'user' }>('/api/invite/finish', { body: { token, ticket, code: c } });
      return { opened: { role: r.role, username: r.username } };
    }
    const a = await newAccount(password);
    const r = await api<{ username: string; role: 'user' }>('/api/invite/finish', { body: { token, ticket, code: c, kdf: a.kdf, authKey: a.authKey, rec: a.rec, header: a.header } });
    return { opened: { role: r.role, username: r.username, dek: a.dek, header: a.header, version: 0 }, recovery: a.recovery };
  }

  // ----- password dimenticata -----
  async recover(username: string, recovery: string, code: string, newPassword: string): Promise<Opened> {
    const user = username.trim().toLowerCase();
    const { kdf } = await api<{ kdf: Kdf }>('/api/recover/prelogin', { body: { username: user } });
    const rc = await derive(normalizeRecovery(recovery), kdf);
    const s = await api<{ ticket: string; header: ServerHeader }>('/api/recover/start', { body: { username: user, recAuth: rc.auth, code: code.replace(/\s/g, '') } });
    const dek = await openKey(rc.kek, s.header.rec);
    if (!dek) throw new Error(tk('Il codice di recupero non apre il portafoglio.'));
    const w = await rewrapPassword(dek, s.header, newPassword);
    const r = await api<{ username: string; role: 'user' }>('/api/recover/finish', { body: { ticket: s.ticket, kdf: w.kdf, authKey: w.authKey, header: w.header } });
    const v = await api<{ version: number }>('/api/vault');
    return { role: r.role, username: r.username, dek, header: w.header, version: v.version };
  }

  // ----- account -----
  private async currentAuth(password: string) {
    const s = this.status!.session!;
    const { kdf } = await api<{ kdf: Kdf }>('/api/prelogin', { body: { username: s.username } });
    return (await derive(password, kdf)).auth;
  }
  async changePassword(oldPassword: string, code: string, newPassword: string) {
    const authKey = await this.currentAuth(oldPassword);
    const vs = serverSession();
    if (this.status?.session?.role === 'user') {
      if (!vs) throw new Error(tk('archivio bloccato'));
      const w = await rewrapPassword(vs.dek, vs.header, newPassword);
      await api('/api/account/password', { body: { authKey, code, kdf: w.kdf, newAuthKey: w.authKey, header: w.header } });
      setServerHeader(w.header);
    } else {
      const kdf = (await import('../core/accountcrypto')).newKdf();
      const d = await derive(newPassword, kdf);
      await api('/api/account/password', { body: { authKey, code, kdf, newAuthKey: d.auth } });
    }
  }
  async newRecovery(password: string, code: string): Promise<string> {
    const vs = serverSession();
    if (!vs) throw new Error(tk('archivio bloccato'));
    const authKey = await this.currentAuth(password);
    const w = await rewrapRecovery(vs.dek, vs.header);
    await api('/api/account/recovery', { body: { authKey, code, rec: w.rec, header: w.header } });
    setServerHeader(w.header);
    return w.recovery;
  }
  async totpStart(password: string, code: string) { return api<Enroll>('/api/account/totp/start', { body: { authKey: await this.currentAuth(password), code } }); }
  totpFinish(ticket: string, code: string) { return api('/api/account/totp/finish', { body: { ticket, code: code.replace(/\s/g, '') } }); }
  async logoutAll() { await api('/api/account/logout-all', { method: 'POST', body: {} }); }
}

export const access = new Access();
export { ApiError };
