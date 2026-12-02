<script lang="ts">
  import { app } from '../stores/app.svelte';
  import { t } from '../i18n/index.svelte';
  import { exchangeOfSymbol } from '../core/markets';
  import { num } from '../core/format';
  import Icon from './Icon.svelte';

  let { auto = false }: { auto?: boolean } = $props();
  let ran = $state(false);
  const pending = $derived(app.unlinkedAliases());

  async function run() { ran = true; await app.recognizeAll(); }
  $effect(() => { if (auto && !ran && pending.length) run(); });
</script>

{#if pending.length || app.suggestions.length}
  <section class="card sug">
    <div class="card-h">
      <div><h2>{t('Riconoscimento automatico')}</h2>
        <p class="hint">{t('Cerco ogni titolo per ISIN e nome, poi confronto i prezzi che hai pagato con le chiusure di quel giorno su ogni borsa candidata.')}</p></div>
      <div class="acts">
        {#if app.suggestions.length > 1}<button class="btn primary sm" onclick={() => app.acceptSuggestions(app.suggestions)}><Icon name="check" size={14} />{t('Conferma tutti')}</button>{/if}
        <button class="btn sm" onclick={run} disabled={app.recognizing}><Icon name="search" size={14} />{app.recognizing ? t('Verifica in corso…') : ran ? t('Riprova') : t('Riconosci automaticamente')}</button>
      </div>
    </div>
    <div class="list">
      {#each app.suggestions as s (s.alias)}
        {@const ex = exchangeOfSymbol(s.symbol)}
        <div class="row">
          <div class="from"><span class="faint">{t('Nel tuo estratto conto')}</span><b>{s.alias}</b></div>
          <Icon name="arrow" size={16} />
          <div class="to"><b>{s.name}</b><span class="faint num">{s.symbol}{ex ? ` · ${t(ex.name)}` : ''}{s.isin ? ` · ${s.isin}` : ''}</span></div>
          <span class="tag {s.matched === s.total ? 'up' : 'warn'}" title={t('Scarto medio fra prezzo pagato e chiusura: {x}%', { x: num(s.avgDev * 100, 1) })}>{t('{a} operazioni su {b} coerenti', { a: s.matched, b: s.total })}</span>
          <button class="btn sm" onclick={() => app.acceptSuggestions([s])}>{t('Conferma')}</button>
        </div>
      {/each}
      {#if ran && !app.recognizing && pending.length && !app.suggestions.length}
        <p class="muted pad">{t('Nessun titolo riconosciuto con certezza: collegali a mano con “Collega”.')}</p>
      {:else if ran && !app.recognizing && pending.length > app.suggestions.length && app.suggestions.length}
        <p class="faint pad">{t('Gli altri titoli non hanno superato la verifica sui prezzi: collegali a mano.')}</p>
      {/if}
    </div>
  </section>
{/if}

<style>
  .sug { border-color: color-mix(in oklab, var(--accent) 45%, var(--line)); }
  .card-h p { margin-top: 4px; max-width: 70ch; }
  .acts { display: flex; gap: 8px; }
  .list { padding: 6px 20px 14px; }
  .row { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1.4fr) auto auto; gap: 14px; align-items: center; padding: 10px 0; border-bottom: 1px solid var(--line); color: var(--text-3); }
  .row:last-child { border-bottom: 0; }
  .from, .to { display: grid; min-width: 0; color: var(--text); }
  .from span, .to span { font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pad { padding: 8px 0; font-size: 13px; }
</style>
