<script lang="ts">
  import { t } from '../../i18n/index.svelte';
  import { app } from '../../stores/app.svelte';
  import { assistant } from '../../assistant/index.svelte';
  import { privacy } from '../../core/privacy.svelte';
  import { timeIt } from '../../core/format';
  import Icon from '../Icon.svelte';

  let { theme, ontheme }: { theme: string; ontheme: () => void } = $props();
  const updated = $derived(app.lastUpdate ? timeIt(app.lastUpdate / 1000) : '');
  const mac = /Mac/.test(navigator.userAgent);
</script>

<header class="topbar noprint">
  <button class="find" onclick={() => (app.paletteOpen = true)} data-tour="search">
    <Icon name="search" size={16} /><span>{t('Cerca titoli, comandi, guida')}</span><kbd>{mac ? '⌘' : 'Ctrl'} K</kbd>
  </button>
  <span class="grow"></span>
  {#if app.accounts.length > 1}
    <label class="sr" for="acc-top">{t('Conto')}</label>
    <select id="acc-top" value={String(app.account)} onchange={(e) => (app.account = e.currentTarget.value === 'all' ? 'all' : +e.currentTarget.value)}>
      <option value="all">{t('Tutti i conti')}</option>
      {#each app.accounts as a}<option value={String(a.id)}>{a.name}</option>{/each}
    </select>
  {/if}
  <div class="seg cur" role="group" aria-label={t('Valuta')}>
    {#each ['EUR', 'USD'] as c}<button aria-pressed={app.displayCurrency === c} onclick={() => app.saveSetting('display_currency', c)}>{c}</button>{/each}
  </div>
  <button class="refresh" onclick={() => app.refreshMarket(true)} title={t('Aggiorna quotazioni')} aria-label={t('Aggiorna quotazioni')} data-tour="refresh">
    <span class="ico" class:spin={app.marketBusy}><Icon name="refresh" size={16} /></span>{#if updated}<span class="num">{updated}</span>{/if}
  </button>
  <button class="icon-btn" onclick={() => privacy.toggle()} aria-pressed={privacy.on} aria-label={privacy.on ? t('Mostra gli importi') : t('Nascondi gli importi')} title={privacy.on ? t('Mostra gli importi') : t('Nascondi gli importi')}><Icon name={privacy.on ? 'eyeoff' : 'eye'} /></button>
  <button class="icon-btn" onclick={ontheme} aria-label={t('Cambia tema')} title={t('Cambia tema')}><Icon name={theme === 'dark' ? 'sun' : 'moon'} /></button>
  {#if app.protected}<button class="icon-btn" onclick={() => app.lock()} aria-label={t('Blocca Marea')} title={t('Blocca Marea')}><Icon name="lock" /></button>{/if}
  <button class="btn ask" onclick={() => assistant.toggle()} aria-pressed={assistant.open} title="{t('Assistente')} · {mac ? '⌘' : 'Ctrl'} J" data-tour="assistant"><Icon name="chat" size={16} /><span>{t('Assistente')}</span></button>
</header>

<style>
  .topbar { display: flex; align-items: center; gap: 8px; height: 56px; padding: 0 24px; border-bottom: 1px solid var(--line); background: var(--bg); }
  .grow { flex: 1; }
  .find { display: flex; align-items: center; gap: 8px; width: min(400px, 40vw); min-height: 36px; padding: 0 8px 0 12px; border: 1px solid var(--line-2); border-radius: var(--r-sm); background: var(--surface); color: var(--text-3); text-align: left; }
  .find:hover { border-color: var(--text-3); }
  .find span { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .refresh { display: inline-flex; align-items: center; gap: 8px; min-height: 36px; padding: 0 10px; border: 0; background: transparent; border-radius: var(--r-sm); color: var(--text-2); font-size: 13px; }
  .refresh:hover { background: var(--surface-2); color: var(--text); }
  .ico { display: grid; place-items: center; }
  .spin { animation: spin 0.9s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .cur { align-self: center; }
  .icon-btn[aria-pressed='true'] { color: var(--accent); }
  @media (max-width: 1100px) { .ask { padding: 0; width: 36px; } .ask span { display: none; } }
</style>
