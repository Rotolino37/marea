// Richieste HTTP verso le fonti di prezzo. Nell'app passano da Rust (niente limiti CORS).
import { isTauri } from '../data/db';
import { t } from '../i18n/index.svelte';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

export class NetError extends Error { constructor(msg: string, public status?: number) { super(msg); } }

export async function getText(url: string, timeoutMs = 12000): Promise<string> {
  if (!isTauri()) throw new NetError(t('Le quotazioni dal vivo sono disponibili solo nell’app desktop'));
  const { fetch } = await import('@tauri-apps/plugin-http');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html,application/json;q=0.9,*/*;q=0.8', 'Accept-Language': 'it-IT,it;q=0.9,en;q=0.8' }, signal: ctl.signal });
    if (!r.ok) throw new NetError(`HTTP ${r.status}`, r.status);
    return await r.text();
  } catch (e) {
    if (e instanceof NetError) throw e;
    throw new NetError(ctl.signal.aborted ? t('tempo scaduto') : t('rete non raggiungibile'));
  } finally { clearTimeout(timer); }
}

export async function getJson<T>(url: string): Promise<T> {
  const body = await getText(url);
  try { return JSON.parse(body) as T; } catch { throw new NetError(t('risposta non valida')); }
}
