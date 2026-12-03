import { app } from '../stores/app.svelte';
import { i18n, tk } from '../i18n/index.svelte';
import { deepl } from './net';

export type Engine = 'local' | 'deepl+local' | 'deepl';
export interface DeepLUsage { used: number; limit: number }

const DEEPL_TARGET: Record<string, string> = { it: 'IT', en: 'EN-GB', fr: 'FR', de: 'DE', es: 'ES' };

class Translator {
  busy = $state(false);
  downloading = $state<{ done: number; total: number } | null>(null);
  usage = $state<DeepLUsage | null>(null);
  private memo = new Map<string, string>();

  get key() { return (app.settings.deepl_key || '').trim(); }
  get keyOk() { return app.settings.deepl_ok === '1' && !!this.key; }
  get engine(): Engine {
    const e = app.settings.translate_engine as Engine;
    return this.keyOk && (e === 'deepl' || e === 'deepl+local') ? e : 'local';
  }
  get target() { return i18n.lang; }

  async checkKey(key: string): Promise<DeepLUsage> {
    const r = await deepl(key, 'usage');
    if (r.status === 403 || r.status === 401) throw new Error(tk('Chiave DeepL non valida.'));
    if (r.status !== 200 || typeof r.data?.character_limit !== 'number') throw new Error(tk('DeepL non risponde.'));
    this.usage = { used: r.data.character_count, limit: r.data.character_limit };
    return this.usage;
  }

  async saveKey(key: string) {
    const k = key.trim();
    if (!k) { await app.saveSetting('deepl_key', ''); await app.saveSetting('deepl_ok', '0'); this.usage = null; return; }
    await this.checkKey(k);
    await app.saveSetting('deepl_key', k);
    await app.saveSetting('deepl_ok', '1');
    if (!app.settings.translate_engine || app.settings.translate_engine === 'local') await app.saveSetting('translate_engine', 'deepl+local');
  }

  private async viaDeepL(texts: string[], from: string, to: string) {
    const r = await deepl(this.key, 'translate', { text: texts, target_lang: DEEPL_TARGET[to] || to.toUpperCase(), source_lang: from.toUpperCase() });
    if (r.status === 456) throw new Error(tk('Quota DeepL esaurita per questo mese.'));
    if (r.status === 403) { await app.saveSetting('deepl_ok', '0'); throw new Error(tk('Chiave DeepL non più valida.')); }
    if (r.status !== 200 || !Array.isArray(r.data?.translations)) throw new Error(tk('DeepL non risponde.'));
    return (r.data.translations as { text: string }[]).map((x) => x.text);
  }

  private async viaLocal(texts: string[], from: string, to: string) {
    const local = await import('./local');
    local.progress.onDownload = (done, total) => { this.downloading = done < total ? { done, total } : null; };
    try { return await local.translateLocal(texts, from, to); }
    finally { this.downloading = null; }
  }

  cached(text: string, from: string, to = this.target) { return this.memo.get(`${from}>${to}:${text}`); }

  async translate(texts: string[], from: string, to = this.target): Promise<string[]> {
    if (!from || from === to) return texts;
    const todo = [...new Set(texts.filter((x) => x && !this.memo.has(`${from}>${to}:${x}`)))];
    if (todo.length) {
      {
        this.busy = true;
        try {
          let out: string[];
          const e = this.engine;
          if (e === 'local') out = await this.viaLocal(todo, from, to);
          else {
            try { out = await this.viaDeepL(todo, from, to); }
            catch (err) { if (e === 'deepl') throw err; out = await this.viaLocal(todo, from, to); }
          }
          todo.forEach((x, i) => this.memo.set(`${from}>${to}:${x}`, out[i] ?? x));
        } finally { this.busy = false; }
      }
    }
    return texts.map((x) => (x ? this.memo.get(`${from}>${to}:${x}`) ?? x : x));
  }
}

export const translator = new Translator();
