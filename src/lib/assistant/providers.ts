import { api, isServer, isTauri } from '../platform';
import { t, tk } from '../i18n/index.svelte';

export interface Provider { id: string; name: string; kind: 'openai' | 'anthropic'; base: string; keys?: string; local?: boolean; listed?: boolean; suggest?: string }

export const PROVIDERS: Provider[] = [
  { id: 'anthropic', name: 'Anthropic (Claude)', kind: 'anthropic', base: 'https://api.anthropic.com/v1', keys: 'https://console.anthropic.com/settings/keys' },
  { id: 'openai', name: 'OpenAI (GPT)', kind: 'openai', base: 'https://api.openai.com/v1', keys: 'https://platform.openai.com/api-keys' },
  { id: 'google', name: 'Google (Gemini)', kind: 'openai', base: 'https://generativelanguage.googleapis.com/v1beta/openai', keys: 'https://aistudio.google.com/apikey' },
  { id: 'mistral', name: 'Mistral', kind: 'openai', base: 'https://api.mistral.ai/v1', keys: 'https://console.mistral.ai/api-keys' },
  { id: 'openrouter', name: 'OpenRouter', kind: 'openai', base: 'https://openrouter.ai/api/v1', keys: 'https://openrouter.ai/keys' },
  { id: 'groq', name: 'Groq', kind: 'openai', base: 'https://api.groq.com/openai/v1', keys: 'https://console.groq.com/keys' },
  { id: 'deepseek', name: 'DeepSeek', kind: 'openai', base: 'https://api.deepseek.com/v1', keys: 'https://platform.deepseek.com/api_keys' },
  { id: 'xai', name: 'xAI (Grok)', kind: 'openai', base: 'https://api.x.ai/v1', keys: 'https://console.x.ai' },
  { id: 'cohere', name: 'Cohere', kind: 'openai', base: 'https://api.cohere.ai/compatibility/v1', keys: 'https://dashboard.cohere.com/api-keys', listed: false, suggest: 'command-a-03-2025' },
  { id: 'together', name: 'Together AI', kind: 'openai', base: 'https://api.together.xyz/v1', keys: 'https://api.together.ai/settings/api-keys' },
  { id: 'perplexity', name: 'Perplexity', kind: 'openai', base: 'https://api.perplexity.ai', keys: 'https://www.perplexity.ai/settings/api', listed: false, suggest: 'sonar' },
  { id: 'cerebras', name: 'Cerebras', kind: 'openai', base: 'https://api.cerebras.ai/v1', keys: 'https://cloud.cerebras.ai' },
  { id: 'fireworks', name: 'Fireworks', kind: 'openai', base: 'https://api.fireworks.ai/inference/v1', keys: 'https://fireworks.ai/account/api-keys' },
  { id: 'huggingface', name: 'Hugging Face', kind: 'openai', base: 'https://router.huggingface.co/v1', keys: 'https://huggingface.co/settings/tokens' },
  { id: 'ollama', name: tk('Ollama (sul tuo computer)'), kind: 'openai', base: 'http://localhost:11434/v1', local: true },
  { id: 'lmstudio', name: tk('LM Studio (sul tuo computer)'), kind: 'openai', base: 'http://localhost:1234/v1', local: true },
  { id: 'custom', name: tk('Altro servizio compatibile con OpenAI'), kind: 'openai', base: '', local: true },
];

export const providerById = (id: string | undefined) => PROVIDERS.find((p) => p.id === id) ?? null;

export interface Connection { provider: Provider; key: string; model: string; base: string }
export interface Turn { role: 'user' | 'assistant'; content: string }

tk('Servizio AI non consentito: l’amministratore può aggiungerlo con MAREA_AI_HOSTS.'); tk('Troppe richieste all’assistente: riprova fra qualche minuto.'); tk('Servizio AI non raggiungibile.');

export class AiError extends Error { constructor(msg: string, public status = 0) { super(msg); } }

const headers = (c: Pick<Connection, 'provider' | 'key'>): Record<string, string> => {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (c.provider.kind === 'anthropic') { h['x-api-key'] = c.key; h['anthropic-version'] = '2023-06-01'; }
  else if (c.key) h.Authorization = `Bearer ${c.key}`;
  if (c.provider.id === 'openrouter') { h['HTTP-Referer'] = 'https://github.com/Rotolino37/marea'; h['X-Title'] = 'Marea'; }
  return h;
};
export const endpoint = (c: Pick<Connection, 'base'>, path: string) => c.base.trim().replace(/\/+$/, '') + path;

async function send(url: string, method: 'GET' | 'POST', head: Record<string, string>, body: unknown, onText: (s: string) => void, signal?: AbortSignal): Promise<number> {
  const payload = body == null ? null : JSON.stringify(body);
  if (isTauri()) {
    const { invoke, Channel } = await import('@tauri-apps/api/core');
    const ch = new Channel<string>();
    ch.onmessage = onText;
    const id = crypto.randomUUID();
    const stop = () => { invoke('ai_cancel', { id }).catch(() => {}); };
    signal?.addEventListener('abort', stop, { once: true });
    try { return await invoke<number>('ai_request', { id, req: { url, method, headers: head, body: payload }, onChunk: ch }); }
    catch (e) { throw new AiError(String(e)); }
    finally { signal?.removeEventListener('abort', stop); }
  }
  if (!isServer()) throw new AiError(t('Il collegamento a un modello AI funziona nell’app installata o sul tuo server.'));
  const r = await api<Response>('/api/ai', { body: { url, method, headers: head, body: payload }, signal }).catch((e) => { throw new AiError(t((e as Error).message)); });
  const up = +(r.headers.get('x-upstream-status') || 200);
  const reader = r.body!.getReader(), dec = new TextDecoder();
  for (;;) { const { done, value } = await reader.read(); if (done) break; onText(dec.decode(value, { stream: true })); }
  return up;
}

function explain(status: number, raw: string): AiError {
  let msg = '';
  try { const j = JSON.parse(raw); const e = Array.isArray(j) ? j[0]?.error : j?.error; msg = typeof e === 'string' ? e : e?.message || j?.message || ''; } catch { msg = raw.slice(0, 200); }
  if (status === 401 || status === 403) return new AiError(t('Chiave non accettata dal servizio.') + (msg ? ` ${msg}` : ''), status);
  if (status === 404) return new AiError(t('Modello o indirizzo non trovato.') + (msg ? ` ${msg}` : ''), status);
  if (status === 429) return new AiError(t('Limite di richieste o credito esaurito.') + (msg ? ` ${msg}` : ''), status);
  return new AiError(msg || `HTTP ${status}`, status);
}

const CHATLIKE = /embed|whisper|tts|dall|image|moderation|audio|realtime|transcri|rerank|guard|ocr|speech|video|veo|imagen|aqa|sora/i;
export async function listModels(c: Omit<Connection, 'model'>): Promise<string[]> {
  if (c.provider.listed === false) return c.provider.suggest ? [c.provider.suggest] : [];
  let raw = '';
  const st = await send(endpoint(c, c.provider.kind === 'anthropic' ? '/models?limit=100' : '/models'), 'GET', headers(c), null, (s) => { raw += s; });
  if (st !== 200) throw explain(st, raw);
  let d: unknown;
  try { d = JSON.parse(raw); } catch { throw new AiError(t('Risposta non riconosciuta dal servizio.')); }
  const list = (Array.isArray(d) ? d : (d as { data?: unknown[] })?.data ?? []) as { id?: string; name?: string }[];
  return [...new Set(list.map((m) => String(m.id || m.name || '').replace(/^models\//, '')).filter((x) => x && !CHATLIKE.test(x)))].sort();
}

export class SseReader {
  private buf = '';
  push(chunk: string): string[] {
    this.buf += chunk;
    const out: string[] = [];
    let i: number;
    while ((i = this.buf.search(/\r?\n/)) >= 0) {
      const line = this.buf.slice(0, i);
      this.buf = this.buf.slice(i + (this.buf[i] === '\r' ? 2 : 1));
      if (line.startsWith('data:')) { const v = line.slice(5).trim(); if (v && v !== '[DONE]') out.push(v); }
    }
    return out;
  }
}

export function deltaOf(kind: Provider['kind'], json: string): string {
  let j: any;
  try { j = JSON.parse(json); } catch { return ''; }
  if (j.error || j.type === 'error') throw new AiError(j.error?.message || t('Il servizio ha interrotto la risposta.'));
  if (kind === 'anthropic') return j.type === 'content_block_delta' && j.delta?.type === 'text_delta' ? j.delta.text : '';
  const d = j.choices?.[0]?.delta?.content;
  return typeof d === 'string' ? d : Array.isArray(d) ? d.map((x: { text?: string }) => x.text || '').join('') : '';
}

export function requestBody(c: Connection, system: string, turns: Turn[]): Record<string, unknown> {
  if (c.provider.kind === 'anthropic') return { model: c.model, max_tokens: 4096, stream: true, system, messages: turns };
  return { model: c.model, stream: true, messages: [{ role: 'system', content: system }, ...turns] };
}

export async function chat(c: Connection, system: string, turns: Turn[], onDelta: (s: string) => void, signal?: AbortSignal): Promise<string> {
  const sse = new SseReader();
  let full = '', raw = '';
  const status = await send(endpoint(c, c.provider.kind === 'anthropic' ? '/messages' : '/chat/completions'), 'POST', headers(c), requestBody(c, system, turns), (s) => {
    if (raw.length < 20_000) raw += s;
    for (const d of sse.push(s)) { const x = deltaOf(c.provider.kind, d); if (x) { full += x; onDelta(x); } }
  }, signal);
  if (signal?.aborted) return full;
  if (status < 200 || status >= 300) throw explain(status, raw);
  if (!full) {
    try { const j = JSON.parse(raw); full = j.choices?.[0]?.message?.content ?? j.content?.[0]?.text ?? ''; } catch {}
    if (!full) throw new AiError(t('Il modello non ha restituito testo.'));
    onDelta(full);
  }
  return full;
}
