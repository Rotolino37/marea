// Dove gira l'interfaccia: app desktop (Tauri), server (Docker/LXC, nel browser o sul telefono) o anteprima con dati di esempio.
export const isTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
export const isServer = () => import.meta.env.VITE_TARGET === 'server';
/** Dati di mercato reali disponibili (app desktop o server). */
export const isLive = () => isTauri() || isServer();

export class ApiError extends Error { constructor(msg: string, public status: number, public code?: string, public data?: unknown) { super(msg); } }

/** Chiamata alle API del server: stessa origine, cookie di sessione, intestazione anti-CSRF. */
export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; raw?: BodyInit; headers?: Record<string, string>; signal?: AbortSignal } = {}): Promise<T> {
  const headers: Record<string, string> = { 'X-Marea': '1', ...opts.headers };
  let body: BodyInit | undefined = opts.raw;
  if (opts.body !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(opts.body); }
  let r: Response;
  try { r = await fetch(path, { method: opts.method || (body ? 'POST' : 'GET'), headers, body, credentials: 'same-origin', cache: 'no-store', signal: opts.signal }); }
  catch { throw new ApiError('Server non raggiungibile.', 0, 'network'); }
  if (r.status === 204) return null as T;
  const type = r.headers.get('content-type') || '';
  const data = type.includes('json') ? await r.json().catch(() => null) : null;
  if (!r.ok) throw new ApiError(data?.error || `HTTP ${r.status}`, r.status, data?.code, data);
  return (data ?? r) as T;
}

/** Il server ha chiuso la sessione (scaduta o revocata): l'app chiede di accedere di nuovo. */
export const sessionLost = { handler: null as null | (() => void) };
