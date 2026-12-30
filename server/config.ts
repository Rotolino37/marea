import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

declare const __MAREA_VERSION__: string;
export const VERSION = typeof __MAREA_VERSION__ === 'string' ? __MAREA_VERSION__ : 'dev';

const here = (() => { try { return dirname(fileURLToPath(import.meta.url)); } catch { return process.cwd(); } })();
const bool = (v: string | undefined, d: boolean) => (v == null || v === '' ? d : /^(1|true|yes|on)$/i.test(v));

export interface Config {
  dataDir: string;
  staticDir: string;
  host: string;
  port: number;
  tls: 'auto' | 'files' | 'off';
  tlsCert?: string;
  tlsKey?: string;
  trustProxy: boolean;
  hsts: boolean;
  publicUrl?: string;
  masterKeyFile?: string;
  maxVaultMb: number;
  aiHosts: string[];
}

export function loadConfig(env = process.env): Config {
  const cert = env.MAREA_TLS_CERT, key = env.MAREA_TLS_KEY;
  const tlsRaw = (env.MAREA_TLS || (cert && key ? 'files' : 'auto')).toLowerCase();
  const tls = tlsRaw === 'off' ? 'off' : tlsRaw === 'files' ? 'files' : 'auto';
  return {
    dataDir: resolve(env.MAREA_DATA || '/data'),
    staticDir: resolve(env.MAREA_STATIC || join(here, 'public')),
    host: env.MAREA_HOST || '0.0.0.0',
    port: +(env.MAREA_PORT || (tls === 'off' ? 8080 : 8443)),
    tls, tlsCert: cert, tlsKey: key,
    trustProxy: bool(env.MAREA_TRUST_PROXY, false),
    hsts: bool(env.MAREA_HSTS, false),
    publicUrl: env.MAREA_PUBLIC_URL ? env.MAREA_PUBLIC_URL.replace(/\/+$/, '') : undefined,
    masterKeyFile: env.MAREA_MASTER_KEY_FILE || undefined,
    maxVaultMb: Math.max(5, +(env.MAREA_MAX_VAULT_MB || 64)),
    aiHosts: (env.MAREA_AI_HOSTS || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean),
  };
}
