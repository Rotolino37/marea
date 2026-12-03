import { download } from './net';

const BASE = 'https://storage.googleapis.com/bergamot-models-sandbox/0.3.3';
const CACHE = 'marea-translate-v1';

interface FileRef { name: string; size: number; expectedSha256Hash: string }
type Registry = Record<string, { model: FileRef; lex: FileRef; vocab: FileRef }>;
type Pair = { from: string; to: string };

let registry: Promise<Registry> | null = null;
let worker: Worker | null = null;
let ready: Promise<void> | null = null;
let serial = 0;
const pending = new Map<number, { ok: (v: any) => void; ko: (e: Error) => void }>();
const loaded = new Map<string, Promise<void>>();

export const progress = { onDownload: null as null | ((bytes: number, total: number) => void) };

function call<T>(name: string, ...args: unknown[]): Promise<T> {
  return new Promise((ok, ko) => {
    const id = ++serial;
    pending.set(id, { ok, ko });
    worker!.postMessage({ id, name, args });
  });
}

function start() {
  if (ready) return ready;
  worker = new Worker('/bergamot/translator-worker.js');
  worker.addEventListener('message', ({ data: { id, result, error } }) => {
    const p = pending.get(id);
    if (!p) return;
    pending.delete(id);
    if (error) p.ko(Object.assign(new Error(error.message || 'errore di traduzione'), error));
    else p.ok(result);
  });
  ready = call<void>('initialize', { cacheSize: 0, useNativeIntGemm: false }).catch((e) => { ready = null; worker?.terminate(); worker = null; throw e; });
  return ready;
}

async function getRegistry(): Promise<Registry> {
  if (!registry) registry = cached(`${BASE}/registry.json`, null).then((b) => JSON.parse(new TextDecoder().decode(b))).catch((e) => { registry = null; throw e; });
  return registry;
}

async function sha256(buf: ArrayBuffer) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
  return Array.from(h, (x) => x.toString(16).padStart(2, '0')).join('');
}

async function cached(url: string, hash: string | null): Promise<ArrayBuffer> {
  let store: Cache | null = null;
  try { store = await caches.open(CACHE); } catch { store = null; }
  const hit = await store?.match(url);
  if (hit) return hit.arrayBuffer();
  const buf = await download(url);
  if (hash && (await sha256(buf)) !== hash) throw new Error('modello di traduzione danneggiato: riprova');
  await store?.put(url, new Response(buf.slice(0))).catch(() => {});
  return buf;
}

async function route(from: string, to: string): Promise<Pair[]> {
  const reg = await getRegistry();
  if (reg[from + to]) return [{ from, to }];
  if (from !== 'en' && to !== 'en' && reg[from + 'en'] && reg['en' + to]) return [{ from, to: 'en' }, { from: 'en', to }];
  throw new Error(`traduzione ${from}→${to} non disponibile`);
}

export async function supported(from: string, to: string) {
  try { await route(from, to); return true; } catch { return false; }
}

function ensure(p: Pair): Promise<void> {
  const key = p.from + p.to;
  let l = loaded.get(key);
  if (!l) {
    l = (async () => {
      const files = (await getRegistry())[key];
      const parts = [files.model, files.lex, files.vocab];
      const total = parts.reduce((a, f) => a + f.size, 0);
      let done = 0;
      const [model, lex, vocab] = await Promise.all(parts.map(async (f) => {
        const b = await cached(`${BASE}/${key}/${f.name}`, f.expectedSha256Hash);
        done += f.size; progress.onDownload?.(done, total);
        return b;
      }));
      await call('loadTranslationModel', p, { model, shortlist: lex, vocabs: [vocab], qualityModel: null, config: {} });
    })();
    l.catch(() => loaded.delete(key));
    loaded.set(key, l);
  }
  return l;
}

export async function translateLocal(texts: string[], from: string, to: string): Promise<string[]> {
  if (!texts.length || from === to) return texts;
  const models = await route(from, to);
  await start();
  for (const m of models) await ensure(m);
  const out: string[] = [];
  for (let i = 0; i < texts.length; i += 16) {
    const chunk = texts.slice(i, i + 16);
    const r = await call<{ target: { text: string } }[]>('translate', { models, texts: chunk.map((text) => ({ text, html: false })) });
    out.push(...r.map((x) => x.target.text));
  }
  return out;
}

export async function modelsSize(): Promise<number> {
  try {
    const c = await caches.open(CACHE);
    let n = 0;
    for (const req of await c.keys()) { const r = await c.match(req); if (r) n += (await r.arrayBuffer()).byteLength; }
    return n;
  } catch { return 0; }
}

export async function clearModels() {
  try { await caches.delete(CACHE); } catch {}
  loaded.clear();
  worker?.terminate(); worker = null; ready = null;
}
