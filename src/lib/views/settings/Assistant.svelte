<script lang="ts">
  import { assistant, type Share } from '../../assistant/index.svelte';
  import { PROVIDERS, providerById } from '../../assistant/providers';
  import { t, tk } from '../../i18n/index.svelte';
  import { isLive } from '../../platform';
  import { app } from '../../stores/app.svelte';
  import Icon from '../../ui/Icon.svelte';
  import { openExternal } from '../../ui/external';

  let id = $state(assistant.providerId || 'anthropic');
  let key = $state('');
  let base = $state('');
  let list = $state<string[]>([]);
  let busy = $state(false);
  let err = $state('');
  const p = $derived(providerById(id)!);
  const saved = $derived(!!assistant.keys[id]);
  const active = $derived(assistant.providerId === id && (p.local || saved));
  $effect(() => { base = assistant.bases[id] || providerById(id)!.base; key = ''; list = []; err = ''; });

  async function connect() {
    busy = true; err = '';
    try { list = await assistant.connect(id, key, base); key = ''; if (!list.length && !assistant.models[id]) err = t('Il servizio non elenca i modelli: scrivi il nome qui sotto.'); }
    catch (e) { err = (e as Error).message || String(e); }
    finally { busy = false; }
  }
  const SHARE: [Share, string][] = [['none', tk('Niente')], ['weights', tk('Solo percentuali')], ['full', tk('Dati completi')]];
</script>

<section>
  <h3>{t('Modello AI')}</h3>
  {#if !isLive()}<p class="hint">{t('Il collegamento a un modello AI funziona nell’app installata o sul tuo server.')}</p>{/if}
  <form onsubmit={(e) => { e.preventDefault(); connect(); }}>
    <div class="g2">
      <div class="field"><label for="ai-p">{t('Servizio')}</label><select id="ai-p" bind:value={id}>{#each PROVIDERS as x}<option value={x.id}>{t(x.name)}</option>{/each}</select></div>
      {#if p.local}<div class="field"><label for="ai-b">{t('Indirizzo')}</label><input id="ai-b" type="url" bind:value={base} placeholder="http://192.168.1.20:11434/v1" spellcheck="false" /></div>{/if}
      {#if !p.local || p.id === 'custom'}
        <div class="field"><label for="ai-k">{t('Chiave API')}</label><input id="ai-k" type="password" bind:value={key} autocomplete="off" spellcheck="false" placeholder={saved ? '••••••••••••' : ''} />
          {#if p.keys}<button type="button" class="lnk" onclick={() => openExternal(p.keys!)}>{t('Crea una chiave')}<Icon name="external" size={13} /></button>{/if}</div>
      {/if}
    </div>
    <div class="btns">
      <button class="btn primary" disabled={busy || !isLive() || (!p.local && !key.trim() && !saved)}>{busy ? t('Collegamento in corso') : active ? t('Aggiorna modelli') : t('Collega il servizio')}</button>
      {#if active}<button type="button" class="btn" onclick={() => assistant.disconnect(id)}>{t('Scollega il servizio')}</button>{/if}
    </div>
  </form>
  {#if err}<p class="err" role="alert"><Icon name="alert" size={16} />{err}</p>{/if}
  {#if active}
    <div class="field"><label for="ai-m">{t('Modello')}</label>
      <input id="ai-m" type="text" list="ai-ml" spellcheck="false" value={assistant.models[id] || ''} onchange={(e) => assistant.setModel(id, e.currentTarget.value)} />
      <datalist id="ai-ml">{#each list as m}<option value={m}></option>{/each}</datalist></div>
  {/if}
</section>

<section>
  <h3>{t('Dati inviati al modello')}</h3>
  <div class="seg" role="group" aria-label={t('Dati inviati al modello')}>{#each SHARE as [k, l]}<button aria-pressed={assistant.share === k} onclick={() => app.saveSetting('ai_share', k)}>{t(l)}</button>{/each}</div>
  <label class="check"><input type="checkbox" checked={assistant.useNews} onchange={(e) => app.saveSetting('ai_news', e.currentTarget.checked ? '1' : '0')} /><span>{t('Allega le notizie sui tuoi titoli')}</span></label>
</section>

<section>
  <h3>{t('Livello delle risposte')}</h3>
  <div class="seg" role="group" aria-label={t('Livello delle risposte')}>
    <button aria-pressed={assistant.depth === 'plain'} onclick={() => app.saveSetting('ai_depth', 'plain')}>{t('Essenziale')}</button>
    <button aria-pressed={assistant.depth === 'technical'} onclick={() => app.saveSetting('ai_depth', 'technical')}>{t('Tecnico')}</button>
  </div>
</section>

<style>
  form { display: grid; gap: 16px; }
  .g2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; align-items: start; }
  .lnk { justify-self: start; display: inline-flex; align-items: center; gap: 4px; border: 0; background: none; padding: 0; font-size: 13px; color: var(--accent-2); }
  .lnk:hover { text-decoration: underline; text-underline-offset: 3px; }
  .err { display: flex; gap: 8px; align-items: flex-start; color: var(--loss); font-size: 13px; }
  .err :global(svg) { flex: none; margin-top: 2px; }
  @media screen and (max-width: 560px) { .g2 { grid-template-columns: minmax(0, 1fr); } }
</style>
