// Archivio del server: tutto ciò che finisce su disco è cifrato con la chiave principale (AES-256-GCM).
// I portafogli sono in più cifrati nel browser con la chiave dell'utente: il server non può leggerli.
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync, openSync, fsyncSync, closeSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { open, random, seal, sha256, type Verifier } from './crypto';

export type Role = 'admin' | 'user';
export interface User {
  id: string; username: string; role: Role; created: string; status: 'active' | 'disabled';
  kdf: { salt: string; iter: number };
  verifier: Verifier;
  /** solo utenti: verificatore del codice di recupero */
  rec?: { kdf: { salt: string; iter: number }; verifier: Verifier };
  totp: { secret: string; last: number };
  lastLogin?: string; failed: number; lockedUntil: number;
  vaultVersion: number;
}
export interface Invite { id: string; hash: string; kind: 'invite' | 'reenroll'; username: string; userId?: string; created: string; expires: number; by: string }
export interface Settings { sessionIdleMin: number; sessionMaxHours: number; allowCustomFeeds: boolean; backupKeep: number }
export interface AuditEvent { t: string; type: string; user?: string; ip?: string; detail?: string }
export interface State { v: 1; secret: string; users: User[]; invites: Invite[]; settings: Settings; audit: AuditEvent[]; setupHash?: string; lastBackup?: string }

export const DEFAULT_SETTINGS: Settings = { sessionIdleMin: 30, sessionMaxHours: 12, allowCustomFeeds: false, backupKeep: 14 };

function atomicWrite(path: string, data: Buffer, mode = 0o600) {
  const tmp = `${path}.tmp-${process.pid}`;
  writeFileSync(tmp, data, { mode });
  const fd = openSync(tmp, 'r+'); try { fsyncSync(fd); } finally { closeSync(fd); }
  renameSync(tmp, path);
}

export class Store {
  state!: State;
  private key!: Buffer;
  readonly vaultDir: string;
  readonly backupDir: string;

  constructor(public dir: string, private masterKeyFile?: string) {
    this.vaultDir = join(dir, 'vaults');
    this.backupDir = join(dir, 'backups');
  }

  init() {
    for (const d of [this.dir, this.vaultDir, this.backupDir]) { if (!existsSync(d)) mkdirSync(d, { recursive: true, mode: 0o700 }); }
    try { chmodSync(this.dir, 0o700); } catch { /* volume di proprietà di altri: si prosegue */ }
    this.key = this.loadKey();
    const f = join(this.dir, 'state.enc');
    if (existsSync(f)) this.state = JSON.parse(open(this.key, readFileSync(f), 'state').toString('utf8'));
    else { this.state = { v: 1, secret: random(32).toString('base64'), users: [], invites: [], settings: { ...DEFAULT_SETTINGS }, audit: [] }; this.save(); }
    this.state.settings = { ...DEFAULT_SETTINGS, ...this.state.settings };
  }

  /** Chiave principale: da file indicato (segreto Docker) o generata al primo avvio in master.key (0600). */
  private loadKey(): Buffer {
    const p = this.masterKeyFile || join(this.dir, 'master.key');
    if (existsSync(p)) {
      const raw = readFileSync(p);
      const txt = raw.toString('utf8').trim();
      const k = /^[A-Za-z0-9+/=]{43,44}$/.test(txt) ? Buffer.from(txt, 'base64') : /^[0-9a-f]{64}$/i.test(txt) ? Buffer.from(txt, 'hex') : raw;
      if (k.length !== 32) throw new Error(`chiave principale non valida in ${p}: servono 32 byte (base64 o esadecimale)`);
      return k;
    }
    if (this.masterKeyFile) throw new Error(`chiave principale non trovata: ${p}`);
    if (existsSync(join(this.dir, 'state.enc'))) throw new Error(`master.key mancante in ${this.dir}: senza la chiave i dati non si possono leggere`);
    const k = random(32);
    atomicWrite(p, Buffer.from(k.toString('base64') + '\n'));
    return k;
  }

  get secret() { return Buffer.from(this.state.secret, 'base64'); }

  save() { atomicWrite(join(this.dir, 'state.enc'), seal(this.key, Buffer.from(JSON.stringify(this.state)), 'state')); }

  // ---------- portafogli (già cifrati dal browser, qui cifrati una seconda volta) ----------
  private vp(id: string, part: 'h' | 'd') { if (!/^[a-f0-9]{24}$/.test(id)) throw new Error('id non valido'); return join(this.vaultDir, `${id}.${part}.enc`); }
  readVault(id: string, part: 'h' | 'd'): Buffer | null {
    const p = this.vp(id, part);
    return existsSync(p) ? open(this.key, readFileSync(p), `vault-${part}:${id}`) : null;
  }
  writeVault(id: string, part: 'h' | 'd', data: Buffer) { atomicWrite(this.vp(id, part), seal(this.key, data, `vault-${part}:${id}`)); }
  removeVault(id: string) { for (const part of ['h', 'd'] as const) rmSync(this.vp(id, part), { force: true }); }

  user(id: string) { return this.state.users.find((u) => u.id === id); }
  byName(name: string) { const n = name.trim().toLowerCase(); return this.state.users.find((u) => u.username === n); }
  get adminExists() { return this.state.users.some((u) => u.role === 'admin'); }

  audit(type: string, e: Omit<AuditEvent, 't' | 'type'> = {}) {
    this.state.audit.push({ t: new Date().toISOString(), type, ...e });
    if (this.state.audit.length > 500) this.state.audit.splice(0, this.state.audit.length - 500);
  }

  // ---------- copie giornaliere (restano cifrate) ----------
  backup(): string {
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const dest = join(this.backupDir, stamp);
    mkdirSync(join(dest, 'vaults'), { recursive: true, mode: 0o700 });
    copyFileSync(join(this.dir, 'state.enc'), join(dest, 'state.enc'));
    for (const f of readdirSync(this.vaultDir)) if (f.endsWith('.enc')) copyFileSync(join(this.vaultDir, f), join(dest, 'vaults', f));
    const all = readdirSync(this.backupDir).filter((d) => /^\d{4}-/.test(d)).sort();
    for (const old of all.slice(0, Math.max(0, all.length - this.state.settings.backupKeep))) rmSync(join(this.backupDir, old), { recursive: true, force: true });
    this.state.lastBackup = new Date().toISOString();
    this.save();
    return stamp;
  }
  backups(): { name: string; size: number }[] {
    try {
      return readdirSync(this.backupDir).filter((d) => /^\d{4}-/.test(d)).sort().reverse().map((name) => {
        let size = 0;
        const walk = (p: string) => { for (const f of readdirSync(p)) { const q = join(p, f); const s = statSync(q); size += s.isDirectory() ? (walk(q), 0) : s.size; } };
        walk(join(this.backupDir, name));
        return { name, size };
      });
    } catch { return []; }
  }

  // ---------- configurazione iniziale ----------
  setupFile() { return join(this.dir, 'setup.txt'); }
  /** Se non esiste un amministratore, crea (o rigenera) il codice di prima configurazione in setup.txt. */
  ensureSetupToken(make: () => string, url: string): string | null {
    if (this.adminExists) { rmSync(this.setupFile(), { force: true }); if (this.state.setupHash) { delete this.state.setupHash; this.save(); } return null; }
    const f = this.setupFile();
    if (existsSync(f) && this.state.setupHash) {
      const m = /Codice:\s*([A-Z2-7-]+)/.exec(readFileSync(f, 'utf8'));
      if (m && sha256(m[1]) === this.state.setupHash) return f;
    }
    const tok = make();
    this.state.setupHash = sha256(tok);
    this.save();
    atomicWrite(f, Buffer.from([
      'Marea - codice di prima configurazione',
      '',
      `Codice: ${tok}`,
      '',
      `Apri ${url} e incolla il codice nella prima schermata.`,
      'Serve a creare l\'account amministratore. Il file viene eliminato a configurazione completata.',
      '',
    ].join('\n')));
    return f;
  }
  clearSetup() { delete this.state.setupHash; rmSync(this.setupFile(), { force: true }); }
}

export const newId = () => random(12).toString('hex');
