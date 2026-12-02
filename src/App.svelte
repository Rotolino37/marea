<script lang="ts">
  import { t, tk } from './lib/i18n/index.svelte';
  import { app } from './lib/stores/app.svelte';
  import { exchangeOfSymbol, sessionState } from './lib/core/markets';
  import Icon from './lib/ui/Icon.svelte';
  import { isTauri } from './lib/data/db';
  import { buildSnapshot } from './lib/core/snapshot';
  import Logo from './lib/ui/Logo.svelte';
  import Overview from './lib/views/Overview.svelte';
  import Asset from './lib/views/Asset.svelte';
  import Movements from './lib/views/Movements.svelte';
  import Instruments from './lib/views/Instruments.svelte';
  import Import from './lib/views/Import.svelte';
  import Report from './lib/views/Report.svelte';
  import Plan from './lib/views/Plan.svelte';
  import Lock from './lib/views/Lock.svelte';
  import Markets from './lib/views/Markets.svelte';
  import Watchlist from './lib/views/Watchlist.svelte';
  import News from './lib/views/News.svelte';
  import { privacy } from './lib/core/privacy.svelte';
  import Settings from './lib/views/Settings.svelte';
  import Tour from './lib/views/Tour.svelte';
  import UpdateDialog from './lib/views/UpdateDialog.svelte';

  app.init();

  const NAV = [
    { id: 'overview', label: tk('Panoramica'), icon: 'home' },
    { id: 'movements', label: tk('Movimenti'), icon: 'list' },
    { id: 'instruments', label: tk('Strumenti'), icon: 'link' },
    { id: 'import', label: tk('Importa'), icon: 'upload' },
    { id: 'plan', label: tk('Pianifica'), icon: 'plan' },
    { id: 'markets', label: tk('Mercati'), icon: 'globe' },
    { id: 'watchlist', label: tk('Watchlist'), icon: 'star' },
    { id: 'news', label: tk('Notizie'), icon: 'news' },
    { id: 'report', label: tk('Report'), icon: 'report' },
  ] as const;

  // borsa principale del portafoglio, per lo stato della seduta
  const session = $derived.by(() => {
    void app.clock;
    const { open } = app.ready ? app.symbols() : { open: [] };
    const count = new Map<string, number>();
    for (const i of open) { const ex = exchangeOfSymbol(i.symbol); if (ex) count.set(ex.id, (count.get(ex.id) || 0) + 1); }
    const top = [...count.entries()].sort((a, b) => b[1] - a[1])[0];
    if (!top) return null;
    const ex = exchangeOfSymbol(open.find((i) => exchangeOfSymbol(i.symbol)?.id === top[0])!.symbol)!;
    return { ex, ...sessionState(ex, new Date(app.clock)) };
  });

  let theme = $state(document.documentElement.dataset.theme || 'light');
  function toggleTheme() {
    theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('marea-theme', theme); } catch { /* */ }
  }
  const unlinked = $derived(app.result.positions.filter((p) => p.priceState === 'unmapped').length);

  // archivio cifrato: salva prima di chiudere la finestra
  $effect(() => {
    if (!isTauri() || !app.protected || app.locked) return;
    let un: (() => void) | undefined;
    import('@tauri-apps/api/window').then(async ({ getCurrentWindow }) => {
      const w = getCurrentWindow();
      un = await w.onCloseRequested(async (e) => { e.preventDefault(); try { await app.db?.persist?.(); } finally { await w.destroy(); } });
    });
    return () => un?.();
  });

  // connettore MCP: aggiorna la fotografia locale quando cambiano i dati (solo se attivo)
  let snapTimer = 0;
  $effect(() => {
    if (!app.ready || !isTauri() || app.protected || app.settings.mcp_enabled !== '1') return;
    const json = JSON.stringify(buildSnapshot(app.result, app.version, app.taxRate));
    clearTimeout(snapTimer);
    snapTimer = window.setTimeout(() => { import('@tauri-apps/api/core').then(({ invoke }) => invoke('write_mcp_snapshot', { json })).catch(() => {}); }, 1500);
  });
</script>

{#if app.locked}
  <Lock />
{:else}
<div class="shell">
  <aside class="side noprint">
    <div class="brand"><Logo size={30} /><span>Marea</span></div>
    <nav aria-label={t("Sezioni")}>
      {#each NAV as n}
        {@const active = app.route.name === n.id || (n.id === 'overview' && app.route.name === 'asset')}
        <a href={n.id === 'overview' ? '#/' : `#/${n.id}`} class:active aria-current={active ? 'page' : undefined} data-tour="nav-{n.id}">
          <Icon name={n.icon} /><span>{t(n.label)}</span>
          {#if n.id === 'instruments' && unlinked}<b class="badge" title={t("Titoli da collegare")}>{unlinked}</b>{/if}
        </a>
      {/each}
    </nav>
    <div class="grow"></div>
    {#if app.update}
      <button class="update" onclick={() => (app.updateOpen = true)}><Icon name="download" size={16} /><span>{t('Versione {v} disponibile', { v: app.update.version })}</span></button>
    {/if}
    {#if session}
      <div class="session" data-tour="session" title={session.detail}>
        <span class="dot {session.state}"></span>
        <div><b>{t(session.ex.short)}: {session.label.toLowerCase()}</b><span>{session.detail}</span></div>
      </div>
    {/if}
    <div class="tools" style="--n:{app.protected ? 6 : 5}">
      <button class="icon-btn" onclick={() => app.refreshMarket(true)} aria-label={t("Aggiorna quotazioni")} title={t("Aggiorna quotazioni")}><span class="ico" class:spin={app.marketBusy}><Icon name="refresh" /></span></button>
      <button class="icon-btn" onclick={toggleTheme} aria-label={t("Cambia tema")} title={t("Cambia tema")}><Icon name={theme === 'dark' ? 'sun' : 'moon'} /></button>
      <button class="icon-btn" onclick={() => privacy.toggle()} aria-label={privacy.on ? t("Mostra gli importi") : t("Nascondi gli importi")} title={privacy.on ? t("Mostra gli importi") : t("Nascondi gli importi")} aria-pressed={privacy.on}><Icon name={privacy.on ? 'eyeoff' : 'eye'} /></button>
      <button class="icon-btn" onclick={() => (app.tourOpen = true)} aria-label={t("Rivedi il tutorial")} title={t("Rivedi il tutorial")}><Icon name="help" /></button>
      <button class="icon-btn" onclick={() => (app.settingsOpen = true)} aria-label={t("Impostazioni")} title={t("Impostazioni")} data-tour="settings"><Icon name="gear" /></button>
      {#if app.protected}<button class="icon-btn" onclick={() => app.lock()} aria-label={t("Blocca Marea")} title={t("Blocca Marea")}><Icon name="lock" /></button>{/if}
    </div>
  </aside>

  <main id="main" tabindex="-1">
    {#if app.fatal}
      <div class="fatal card"><Icon name="alert" size={28} /><h1>{t("Impossibile aprire i dati")}</h1><p class="muted">{app.fatal}</p></div>
    {:else if !app.ready}
      <div class="loading"><Logo size={44} /><div class="bar"><i></i></div></div>
    {:else}
      {#key app.route.name + (app.route.name === 'asset' ? app.route.key : '')}
        <div class="view">
          {#if app.route.name === 'overview'}<Overview />
          {:else if app.route.name === 'asset'}<Asset key={app.route.key} />
          {:else if app.route.name === 'movements'}<Movements />
          {:else if app.route.name === 'instruments'}<Instruments />
          {:else if app.route.name === 'import'}<Import />
          {:else if app.route.name === 'report'}<Report />
          {:else if app.route.name === 'plan'}<Plan />
          {:else if app.route.name === 'markets'}<Markets />
          {:else if app.route.name === 'watchlist'}<Watchlist />
          {:else if app.route.name === 'news'}<News />{/if}
        </div>
      {/key}
    {/if}
  </main>
</div>
{/if}

{#if app.ready}
  <Settings />
  <UpdateDialog />
  {#if app.tourOpen}<Tour />{/if}
{/if}

<div class="toasts" aria-live="polite">
  {#each app.toasts as toast (toast.id)}<div class="toast {toast.tone || ''}">{toast.text}</div>{/each}
</div>

<style>
  .shell { display: grid; grid-template-columns: 232px minmax(0, 1fr); height: 100vh; }
  .side { background: var(--side); border-right: 1px solid var(--line); display: flex; flex-direction: column; padding: 18px 12px 14px; gap: 4px; min-height: 0; }
  .brand { display: flex; align-items: center; gap: 11px; padding: 4px 8px 22px; font-weight: 700; font-size: 18px; letter-spacing: -0.02em; }
  nav { display: grid; gap: 2px; }
  nav a { display: flex; align-items: center; gap: 11px; padding: 9px 10px; border-radius: 8px; color: var(--text-2); text-decoration: none; font-weight: 550; font-size: 14px; position: relative; }
  nav a:hover { background: var(--surface-2); color: var(--text); }
  nav a.active { background: var(--surface); color: var(--text); box-shadow: 0 0 0 1px var(--line), 0 1px 2px oklch(0% 0 0 / 0.05); }
  nav a.active :global(svg) { color: var(--accent); }
  .badge { margin-left: auto; font-size: 11px; min-width: 20px; height: 20px; border-radius: 99px; display: grid; place-items: center; background: var(--warn-soft); color: var(--warn); }
  .grow { flex: 1; }
  .session { display: flex; gap: 10px; align-items: flex-start; padding: 10px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); margin-bottom: 8px; }
  .session b { display: block; font-size: 12.5px; font-weight: 600; }
  .session span:not(.dot) { display: block; font-size: 11.5px; color: var(--text-3); line-height: 1.4; }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--text-3); margin-top: 5px; flex: none; }
  .dot.open { background: var(--gain-line); animation: pulse 2.4s ease-out infinite; }
  .dot.pre { background: var(--warn); }
  @keyframes pulse { 0% { box-shadow: 0 0 0 0 color-mix(in oklab, var(--gain-line) 50%, transparent); } 70%, 100% { box-shadow: 0 0 0 7px transparent; } }
  .update { display: flex; align-items: center; gap: 8px; border: 1px solid var(--accent); background: var(--accent-soft); color: var(--accent-2); border-radius: 10px; padding: 9px 10px; font-size: 12.5px; font-weight: 600; margin-bottom: 8px; text-align: left; }
  .tools { display: grid; grid-template-columns: repeat(var(--n, 5), minmax(0, 1fr)); justify-items: center; align-items: center; border-top: 1px solid var(--line); padding: 10px 0 0; }
  .session > div { min-width: 0; }
  .ico { display: grid; place-items: center; }
  .spin { animation: spin 0.9s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  main { overflow-y: auto; min-width: 0; outline: none; }
  .view { max-width: 1720px; margin: 0 auto; padding: 28px 32px 64px; animation: fade 0.25s ease; }
  .loading { height: 100%; display: grid; place-items: center; align-content: center; gap: 18px; }
  .bar { width: 140px; height: 3px; background: var(--surface-3); border-radius: 99px; overflow: hidden; }
  .bar i { display: block; width: 40%; height: 100%; background: var(--accent); border-radius: 99px; animation: slide 1.1s ease-in-out infinite; }
  @keyframes slide { from { transform: translateX(-100%); } to { transform: translateX(260%); } }
  .fatal { margin: 80px auto; max-width: 520px; padding: 32px; display: grid; gap: 10px; justify-items: center; text-align: center; }
  .toasts { position: fixed; right: 18px; bottom: 18px; display: grid; gap: 8px; z-index: 80; }
  .toast { background: var(--text); color: var(--bg); padding: 11px 16px; border-radius: var(--r); font-size: 13.5px; max-width: 380px; animation: rise 0.3s var(--ease); box-shadow: var(--shadow); }
  .toast.bad { background: var(--loss); color: #fff; }
  @media (max-width: 900px) {
    .shell { grid-template-columns: 64px minmax(0, 1fr); }
    .brand span, nav a span, .session div, .update span { display: none; }
    .brand { padding-left: 5px; } nav a { justify-content: center; }
    .badge { position: absolute; top: 2px; right: 2px; min-width: 16px; height: 16px; }
    .tools { grid-template-columns: 1fr; gap: 4px; }
    .view { padding: 22px 18px 56px; }
  }
  @media print {
    .shell { display: block; height: auto; }
    main { overflow: visible; }
    .view { padding: 0; max-width: none; }
  }
</style>
