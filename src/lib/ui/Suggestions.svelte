<script lang="ts">
  import { app } from '../stores/app.svelte';
  import { t } from '../i18n/index.svelte';
  import { exchangeOfSymbol } from '../core/markets';
  import Evidence from './Evidence.svelte';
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
      <h2>{t('Riconoscimento automatico')}</h2>
      <div class="acts">
        {#if app.suggestions.length > 1}<button class="btn primary sm" onclick={() => app.acceptSuggestions(app.suggestions)}><Icon name="check" size={14} />{t('Conferma tutti')}</button>{/if}
        <button class="btn sm" onclick={run} disabled={app.recognizing}><Icon name="search" size={14} />{app.recognizing ? (app.recognizeProgress ? t('Verifica {a} di {b}…', { a: Math.min(app.recognizeProgress.done + 1, app.recognizeProgress.total), b: app.recognizeProgress.total }) : t('Verifica in corso…')) : ran ? t('Riprova') : t('Riconosci automaticamente')}</button>
      </div>
    </div>
    <div class="list">
      {#each app.suggestions as s (s.alias)}
        {@const ex = exchangeOfSymbol(s.symbol)}
        <div class="row">
          <b class="from" title={s.alias}>{s.alias}</b>
          <div class="to"><b title={s.name}>{s.name}</b><span class="faint num">{s.symbol}{ex ? ` · ${t(ex.name)}` : ''}{s.isin ? ` · ${s.isin}` : ''}</span><Evidence signals={s.signals} /></div>
          <span class="tag {s.confident ? 'up' : 'warn'}">{s.confident ? t('Verificato') : t('Da controllare')} <span class="num">{Math.round(s.confidence * 100)}%</span></span>
          <div class="acts-row">
            {#if s.alternatives.length}
              <select class="alt" aria-label={t('Altri titoli compatibili con {x}', { x: s.alias })} value={s.symbol} onchange={(e) => app.chooseAlternative(s.alias, (e.currentTarget as HTMLSelectElement).value)}>
                <option value={s.symbol}>{t('Alternative ({n})', { n: s.alternatives.length })}</option>
                {#each s.alternatives as a (a.symbol)}<option value={a.symbol}>{a.symbol} · {a.name} · {a.matched}/{a.total}</option>{/each}
              </select>
            {:else}<span class="alt none" aria-hidden="true"></span>{/if}
            <button class="btn sm" onclick={() => app.acceptSuggestions([s])}>{t('Conferma')}</button>
          </div>
        </div>
      {/each}
      {#if app.recognizeLog.length && !app.recognizing}
        <details class="log">
          <summary>{t('Dettagli della verifica')}</summary>
          {#each app.recognizeLog as l (l.alias)}
            <div class="lg"><b>{l.alias}</b><span class={l.symbol ? 'okc' : 'noc'}>{l.symbol ?? t('non riconosciuto')}</span></div>
            <pre>{l.lines.join('\n')}</pre>
          {/each}
        </details>
      {/if}
      {#if ran && !app.recognizing && pending.length && !app.suggestions.length}
        <p class="muted pad">{t('Nessun titolo riconosciuto con certezza: collegali a mano con “Collega”.')}</p>
      {:else if ran && !app.recognizing && pending.length > app.suggestions.length && app.suggestions.length}
        <p class="faint pad">{t('Gli altri titoli non hanno superato la verifica sui prezzi: collegali a mano.')}</p>
      {/if}
    </div>
  </section>
{/if}

<style>
  .acts { display: flex; gap: 8px; flex-wrap: wrap; }
  .list { padding: 4px 20px 12px; }
  .row { display: grid; grid-template-columns: minmax(144px, 224px) minmax(0, 1fr) auto auto; column-gap: 20px; align-items: center; min-height: 64px; padding: 12px 0; border-bottom: 1px solid var(--line); }
  .row:last-of-type { border-bottom: 0; }
  .from { font-weight: 500; color: var(--text-2); }
  .to { display: grid; gap: 2px; min-width: 0; } .to b { font-weight: 500; }
  .from, .to > b, .to > .faint { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .to > .faint { font-size: 13px; }
  .acts-row { display: grid; grid-template-columns: 144px auto; gap: 8px; align-items: center; }
  .alt { min-height: 32px; font-size: 13px; padding: 0 8px; min-width: 0; }
  .pad { padding: 8px 0; font-size: 13px; }
  .log { margin-top: 8px; font-size: 12px; }
  .log summary { cursor: pointer; color: var(--text-2); padding: 6px 0; }
  .lg { display: flex; justify-content: space-between; gap: 12px; margin-top: 10px; }
  .okc { color: var(--gain); } .noc { color: var(--warn); }
  .log pre { margin: 4px 0 0; padding: 8px 10px; background: var(--surface-2); border-radius: var(--r-sm); white-space: pre-wrap; word-break: break-word; font-size: 11.5px; line-height: 1.45; color: var(--text-2); max-height: 220px; overflow: auto; }
  @media (max-width: 980px) {
    .row { grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: 'from state' 'to to' 'acts acts'; row-gap: 8px; }
    .from { grid-area: from; } .to { grid-area: to; } .row > .tag { grid-area: state; } .acts-row { grid-area: acts; grid-template-columns: minmax(0, 1fr) auto; }
  }
</style>
