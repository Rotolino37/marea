<script lang="ts">
  import { app } from '../stores/app.svelte';
  import { translator, type Engine } from '../translate/index.svelte';
  import { t, tk } from '../i18n/index.svelte';
  import { isLive } from '../platform';
  import Icon from '../ui/Icon.svelte';

  let key = $state('');
  let busy = $state(false);
  let err = $state('');
  let size = $state<number | null>(null);
  const engine = $derived(translator.engine);
  const masked = $derived(translator.key ? translator.key.slice(0, 4) + '••••••••' + translator.key.slice(-6) : '');

  $effect(() => { if (translator.keyOk && !translator.usage) translator.checkKey(translator.key).catch(() => {}); });
  $effect(() => { import('../translate/local').then((m) => m.modelsSize()).then((n) => (size = n)); });

  async function save() {
    busy = true; err = '';
    try { await translator.saveKey(key); key = ''; app.toast(t('Chiave DeepL verificata.'), 'ok'); }
    catch (e) { err = t((e as Error).message || String(e)); }
    finally { busy = false; }
  }
  async function remove() { await translator.saveKey(''); await app.saveSetting('translate_engine', 'local'); }
  async function clear() { const m = await import('../translate/local'); await m.clearModels(); size = 0; app.toast(t('Modelli eliminati.'), 'ok'); }
  const setEngine = (e: Engine) => app.saveSetting('translate_engine', e);
  const OPTS: [Engine, string, string][] = [
    ['local', tk('Sul dispositivo'), tk('Modelli Bergamot scaricati una volta, nessun testo esce dal computer.')],
    ['deepl+local', tk('DeepL, poi sul dispositivo'), tk('Qualità DeepL; se la quota finisce o il servizio non risponde, traduce in locale.')],
    ['deepl', tk('Solo DeepL'), tk('Sempre DeepL. Senza quota o rete la traduzione non è disponibile.')],
  ];
</script>

<section>
  <h3>{t('Traduzione')}</h3>
  <p class="hint">{t('Titoli e anteprime delle notizie, e i profili delle società, nella lingua di Marea.')}</p>
  <div class="opts" role="radiogroup" aria-label={t('Motore di traduzione')}>
    {#each OPTS as [id, label, hint]}
      {@const off = id !== 'local' && !translator.keyOk}
      <label class="opt" class:on={engine === id} class:off>
        <input type="radio" name="engine" checked={engine === id} disabled={off} onchange={() => setEngine(id)} />
        <span><b>{t(label)}</b><span class="hint">{t(hint)}</span></span>
      </label>
    {/each}
  </div>

  <div class="field">
    <label for="dk">{t('Chiave API DeepL')}</label>
    {#if translator.keyOk}
      <div class="row"><code class="num">{masked}</code>
        {#if translator.usage}<span class="hint">{t('{a} di {b} caratteri usati questo mese', { a: translator.usage.used.toLocaleString(), b: translator.usage.limit.toLocaleString() })}</span>{/if}
        <span class="grow"></span><button class="btn sm" onclick={remove}>{t('Rimuovi')}</button></div>
    {:else}
      <form class="row" onsubmit={(e) => { e.preventDefault(); save(); }}>
        <input id="dk" type="password" autocomplete="off" spellcheck="false" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx:fx" bind:value={key} disabled={!isLive()} />
        <button class="btn" type="submit" disabled={busy || key.trim().length < 20}>{busy ? t('Verifica in corso…') : t('Verifica e salva')}</button>
      </form>
      <span class="hint">{t('Il piano DeepL API Free include 500.000 caratteri al mese. La chiave resta nei dati di Marea, cifrata se l’archivio è protetto.')}</span>
    {/if}
    {#if err}<span class="err"><Icon name="alert" size={14} />{err}</span>{/if}
  </div>

  <div class="row"><span class="hint">{size ? t('Modelli sul dispositivo: {n} MB', { n: (size / 1048576).toFixed(0) }) : t('Nessun modello scaricato.')}</span>
    {#if size}<span class="grow"></span><button class="btn sm" onclick={clear}>{t('Elimina i modelli')}</button>{/if}</div>
</section>

<style>
  section { display: grid; gap: 12px; padding-bottom: 16px; border-bottom: 1px solid var(--line); }
  h3 { font-size: 13px; color: var(--text-2); }
  .opts { display: grid; gap: 6px; }
  .opt { display: flex; gap: 10px; align-items: flex-start; padding: 10px 12px; border: 1px solid var(--line); border-radius: var(--r); cursor: pointer; }
  .opt.on { border-color: var(--accent); background: var(--accent-soft); }
  .opt.off { opacity: 0.55; cursor: not-allowed; }
  .opt input { margin-top: 3px; accent-color: var(--accent); }
  .opt > span { display: grid; gap: 2px; }
  .opt b { font-weight: 600; font-size: 13.5px; }
  .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .row input { flex: 1; min-width: 200px; }
  .grow { flex: 1; }
  code { font-size: 12.5px; background: var(--surface-2); border: 1px solid var(--line); border-radius: var(--r-sm); padding: 6px 10px; }
  .err { display: flex; gap: 6px; align-items: center; color: var(--loss); font-size: 12.5px; }
</style>
