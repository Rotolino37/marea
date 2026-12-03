import { api, isServer, isTauri } from '../platform';

export async function download(url: string): Promise<ArrayBuffer> {
  if (isServer()) {
    const path = url.replace('https://storage.googleapis.com/bergamot-models-sandbox/', '');
    const r = await fetch(`/api/translate/model?path=${encodeURIComponent(path)}`, { credentials: 'same-origin' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.arrayBuffer();
  }
  const f = isTauri() ? (await import('@tauri-apps/plugin-http')).fetch : fetch;
  const r = await f(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.arrayBuffer();
}

export interface DeepLReply { status: number; data: any }

export async function deepl(key: string, path: 'translate' | 'usage', body?: unknown): Promise<DeepLReply> {
  if (isServer()) return api<DeepLReply>('/api/translate/deepl', { body: { key, path, body } });
  if (!isTauri()) throw new Error('DeepL è disponibile nell’app installata');
  const { fetch } = await import('@tauri-apps/plugin-http');
  const host = key.trim().endsWith(':fx') ? 'https://api-free.deepl.com' : 'https://api.deepl.com';
  const r = await fetch(`${host}/v2/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `DeepL-Auth-Key ${key.trim()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data: any = null;
  try { data = await r.json(); } catch {}
  return { status: r.status, data };
}
