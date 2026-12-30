<script lang="ts">
  import { i18n, LANGS, systemLang, t, tk, type Lang } from '../i18n/index.svelte';
  import { app, RELEASES_REPO } from '../stores/app.svelte';
  import { isTauri } from '../data/db';
  import Dialog from '../ui/Dialog.svelte';
  import Icon from '../ui/Icon.svelte';
  import { openExternal } from '../ui/external';
  import Security from './Security.svelte';
  import Alerts from './Alerts.svelte';
  import Account from './server/Account.svelte';
  import MailCard from './server/MailCard.svelte';
  import Translation from './Translation.svelte';
  import { isServer } from '../platform';
  import AiSettings from './settings/Assistant.svelte';
  import NewsSources from './settings/NewsSources.svelte';
  import { moveNav, parseNav, toggleNav, NAV_DEFAULT, type NavId } from '../core/nav';
  import { NAV_ITEMS } from '../ui/navItems';

  const nav = $derived(parseNav(app.settings.nav));
  const saveNav = (p: { order: NavId[]; hidden: NavId[] }) => app.saveSetting('nav', JSON.stringify(p));
  function openImport() { app.settingsOpen = false; location.hash = '#/import'; }

  const TABS = $derived([
    ['general', tk('Generale')], ['calc', tk('Calcoli')], ['data', tk('Dati')], ['assistant', tk('Assistente')], ['news', tk('Notizie')],
    ...(isServer() ? [['account', tk('Account')], ['email', tk('Email')]] : [['security', tk('Sicurezza')], ['alerts', tk('Avvisi')]]), ['about', tk('Informazioni')],
  ] as [string, string][]);
  const tab = $derived((TABS.find(([k]) => k === app.settingsTab) ?? TABS[0])[0]);
  let tax = $state('');
  let path = $state('');
  let theme = $state('system');
  $effect(() => {
    if (!app.settingsOpen) return;
    tax = String(app.taxRate);
    try { theme = localStorage.getItem('marea-theme') || 'system'; } catch {}
    if (isTauri()) import('@tauri-apps/api/core').then(({ invoke }) => invoke<string>('data_path')).then((p) => (path = p)).catch(() => {});
  });

  async function saveTax() {
    const v = parseFloat(tax.replace(',', '.'));
    if (!(v >= 0 && v <= 60)) { app.toast(t('Aliquota non valida: indica un valore fra 0 e 60.'), 'bad'); return; }
    await app.saveSetting('tax_rate', String(v));
  }
  function setTheme(t: string) {
    theme = t;
    try { localStorage.setItem('marea-theme', t); } catch {}
    document.documentElement.dataset.theme = t === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t;
  }
  async function openFolder() {
    const { revealItemInDir } = await import('@tauri-apps/plugin-opener');
    await revealItemInDir(path);
  }
  async function exportDb() {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const dest = await save({ defaultPath: `marea-backup-${new Date().toISOString().slice(0, 10)}.db`, filters: [{ name: t('Database Marea'), extensions: ['db'] }] });
    if (!dest) return;
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('export_db', { dest });
    app.toast(t('Copia del database salvata.'), 'ok');
  }
  let mcp = $state<{ exe: string; claude_config: string | null; installed: boolean } | null>(null);
  const mcpOn = $derived(app.settings.mcp_enabled === '1');
  $effect(() => { if (app.settingsOpen && isTauri()) import('@tauri-apps/api/core').then(({ invoke }) => invoke<typeof mcp>('mcp_info')).then((v) => (mcp = v)).catch(() => {}); });
  const snippet = $derived(JSON.stringify({ mcpServers: { marea: { command: mcp?.exe || 'marea.exe', args: ['--mcp'] } } }, null, 2));
  async function toggleMcp(on: boolean) {
    await app.saveSetting('mcp_enabled', on ? '1' : '0');
    if (!on && isTauri()) { const { invoke } = await import('@tauri-apps/api/core'); await invoke('clear_mcp_snapshot').catch(() => {}); }
  }
  async function addToClaude() {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const p = await invoke<string>('install_claude_config');
      if (!mcpOn) await toggleMcp(true);
      mcp = await invoke<typeof mcp>('mcp_info');
      app.toast(t('Aggiunto a Claude Desktop ({p}). Riavvia Claude Desktop per usarlo.', { p }), 'ok');
    } catch (e) { app.toast(t('Configurazione non riuscita: {e}', { e: String(e) }), 'bad'); }
  }
  async function copySnippet() { try { await navigator.clipboard.writeText(snippet); app.toast(t('Configurazione copiata.'), 'ok'); } catch {} }

  async function pickBackupDir() {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const dir = await open({ directory: true, multiple: false, title: t("Cartella per le copie automatiche") });
    if (typeof dir === 'string') { await app.saveSetting('backup_dir', dir); await app.autoBackup(true); }
  }

  async function resetDemo() {
    const { resetBrowserDb } = await import('../data/browser-db');
    resetBrowserDb(); location.reload();
  }
</script>

<Dialog bind:open={app.settingsOpen} title={t("Impostazioni")} xl flush>
<div class="wrap">
  <div class="side" role="tablist" aria-label={t('Impostazioni')} aria-orientation="vertical">
    {#each TABS as [id, label]}<button role="tab" aria-selected={tab === id} onclick={(e) => { app.settingsTab = id; e.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest' }); }}>{t(label)}</button>{/each}
  </div>
  <div class="pane" role="tabpanel">
  {#if tab === 'general'}
  <section class="g2">
    <div class="field"><label for="lang">{t("Lingua")}</label>
      <select id="lang" value={i18n.auto ? 'auto' : i18n.lang} onchange={(e) => i18n.set(e.currentTarget.value as Lang | 'auto')}>
        <option value="auto">{t("Come il sistema")} ({LANGS.find((l) => l.id === systemLang())?.name})</option>
        {#each LANGS as l}<option value={l.id}>{l.name}</option>{/each}
      </select></div>
    <div class="field"><span class="label">{t("Aspetto")}</span>
      <div class="seg" role="group" aria-label={t('Aspetto')}>{#each [['system', tk('Come il sistema')], ['light', tk('Chiaro')], ['dark', tk('Scuro')]] as [k, l]}<button aria-pressed={theme === k} onclick={() => setTheme(k)}>{t(l)}</button>{/each}</div></div>
  </section>
  <section>
    <h3>{t("Menu laterale")}</h3>
    <ul class="navlist">
      {#each nav.order as id, i (id)}
        {@const it = NAV_ITEMS[id]}
        {@const off = nav.hidden.includes(id)}
        <li class:off>
          <Icon name={it.icon} size={16} /><span>{t(it.label)}</span>
          <button class="icon-btn" aria-label={t('Sposta su')} disabled={i === 0} onclick={() => saveNav(moveNav(nav, id, -1))}><Icon name="up" size={14} /></button>
          <button class="icon-btn" aria-label={t('Sposta giù')} disabled={i === nav.order.length - 1} onclick={() => saveNav(moveNav(nav, id, 1))}><span class="dn"><Icon name="up" size={14} /></span></button>
          <label class="vis"><input type="checkbox" checked={!off} disabled={id === 'overview'} onchange={() => saveNav(toggleNav(nav, id))} />{t('Visibile')}</label>
        </li>
      {/each}
    </ul>
    <div class="btns"><button class="btn" onclick={() => saveNav(NAV_DEFAULT)}>{t('Ripristina')}</button></div>
  </section>
  {:else if tab === 'calc'}
  <section>
    <h3>{t("Imposte")}</h3>
    <div class="row">
      <div class="field"><label for="tax">{t("Aliquota sulle plusvalenze (%)")}</label><input id="tax" type="text" inputmode="decimal" bind:value={tax} onchange={saveTax} /></div>
    </div>
  </section>
  <section>
    <h3>{t("Prezzi")}</h3>
    <label class="check"><input type="checkbox" checked={app.preferExchange} onchange={(e) => app.saveSetting('prefer_exchange', e.currentTarget.checked ? '1' : '0')} />
      <span><b>{t("Usa la borsa di acquisto quando possibile")}</b><span class="hint">{t('Per Milano da Borsa Italiana, con Yahoo Finance come riserva.')}</span></span></label>
  </section>
  {:else if tab === 'data'}
  <section>
    <h3>{t("Importa movimenti")}</h3>
    <div class="btns"><button class="btn primary" onclick={openImport}><Icon name="upload" size={16} />{t("Importa un estratto conto")}</button></div>
  </section>
  <section>
    <h3>{t("Archivio")}</h3>
    {#if isTauri()}
      <p class="hint">{t("I dati restano sul tuo computer, in questo file:")} <span class="num path">{path}</span></p>
      <div class="btns"><button class="btn" onclick={openFolder}><Icon name="folder" size={16} />{t("Apri la cartella")}</button>{#if !app.protected}<button class="btn" onclick={exportDb}><Icon name="download" size={16} />{t("Salva una copia")}</button>{/if}</div>
      <div class="bk">
        <div class="field"><span class="label">{t("Copie automatiche")}</span>
          <div class="row1"><input type="text" readonly value={app.settings.backup_dir || ''} placeholder={t("Nessuna cartella scelta")} /><button class="btn" onclick={pickBackupDir}><Icon name="folder" size={16} />{t("Scegli")}</button></div>
          <span class="hint">{t("Per esempio una cartella di OneDrive o del NAS. Con i dati cifrati le copie restano cifrate.")}</span></div>
        {#if app.settings.backup_dir}
          <div class="row2">
            <div class="field"><label for="be">{t("Frequenza")}</label><select id="be" value={app.settings.backup_every || 'day'} onchange={(e) => app.saveSetting('backup_every', e.currentTarget.value)}>
              <option value="start">{t("A ogni avvio")}</option><option value="day">{t("Una volta al giorno")}</option><option value="week">{t("Una volta alla settimana")}</option></select></div>
            <div class="field"><label for="bkk">{t("Copie da tenere")}</label><input id="bkk" type="number" min="1" max="200" value={app.settings.backup_keep || '10'} onchange={(e) => app.saveSetting('backup_keep', e.currentTarget.value)} /></div>
            <button class="btn" onclick={() => app.autoBackup(true)}><Icon name="download" size={16} />{t("Copia ora")}</button>
          </div>
          {#if app.settings.backup_last}<span class="hint">{t("Ultima copia: {d}", { d: new Date(app.settings.backup_last).toLocaleString() })}</span>{/if}
        {/if}
      </div>
    {:else if isServer()}
      <p class="hint">{t("I dati sono sul server di {h}, cifrati con la tua password. Il server ne conserva una copia cifrata ogni giorno; per una copia sul tuo dispositivo usa “Copia dei dati” qui sotto.", { h: location.host })}</p>
    {:else}
      <p class="hint">{t("Anteprima nel browser: i dati di esempio sono salvati in questo browser.")}</p>
      <div class="btns"><button class="btn danger" onclick={resetDemo}>{t("Ripristina i dati di esempio")}</button></div>
    {/if}
  </section>
  {:else if tab === 'assistant'}
  <AiSettings />
  {#if !isServer()}
  <section>
    <h3>{t("Connettore AI (MCP)")}</h3>
    {#if app.protected}<p class="hint">{t("Con i dati cifrati il connettore è disattivato: scriverebbe una copia in chiaro del portafoglio.")}</p>{:else}
    <label class="check"><input type="checkbox" checked={mcpOn} disabled={!isTauri()} onchange={(e) => toggleMcp(e.currentTarget.checked)} />
      <span><b>{t("Permetti agli assistenti AI sul tuo computer di leggere il portafoglio")}</b><span class="hint">{t('Claude Desktop, LM Studio e altri client MCP, in sola lettura.')}</span></span></label>
    {#if mcpOn && isTauri()}
      <div class="btns">
        <button class="btn primary" onclick={addToClaude}><Icon name="link" size={16} />{mcp?.installed ? t("Aggiorna in Claude Desktop") : t("Aggiungi a Claude Desktop")}</button>
        <button class="btn" onclick={copySnippet}><Icon name="file" size={16} />{t("Copia configurazione")}</button>
      </div>
      <pre class="code">{snippet}</pre>
    {:else if !isTauri()}
      <p class="hint">{t("Disponibile nell'app installata.")}</p>
    {/if}
    {/if}
  </section>
  {/if}
  {:else if tab === 'news'}<NewsSources /><Translation />
  {:else if tab === 'security'}<Security />
  {:else if tab === 'alerts'}<Alerts />
  {:else if tab === 'account'}<Account />
  {:else if tab === 'email'}<MailCard />
  {:else}
  <section>
    <h3>Marea {app.version}</h3>
    {#if !isServer()}<label class="check"><input type="checkbox" checked={app.betaUpdates} onchange={(e) => app.saveSetting('beta_updates', e.currentTarget.checked ? '1' : '0')} /><span>{t("Ricevi anche le versioni beta")}</span></label>{/if}
    <div class="btns">
      {#if !isServer()}<button class="btn" onclick={() => app.checkUpdate(true)}><Icon name="refresh" size={16} />{t("Controlla aggiornamenti")}</button>{/if}
      <button class="btn" onclick={() => app.open('guide')}><Icon name="guide" size={16} />{t('Guida')}</button>
      <button class="btn" onclick={() => { app.settingsOpen = false; app.tourOpen = true; }}><Icon name="help" size={16} />{t('Visita guidata')}</button>
      <button class="btn" onclick={() => openExternal(`https://github.com/${RELEASES_REPO}`)}><Icon name="external" size={16} />{t("Pagina del progetto")}</button>
    </div>
    <p class="hint">{t('Licenza MIT')}. {t('Grafici dei prezzi:')} <button class="lnk" onclick={() => openExternal('https://www.tradingview.com/')}>TradingView Lightweight Charts</button></p>
  </section>
  {/if}
  </div>
</div>
</Dialog>

<style>
  .wrap { display: grid; grid-template-columns: 184px minmax(0, 1fr); height: min(640px, calc(100dvh - 120px)); }
  .side { display: grid; align-content: start; gap: 2px; padding: 16px 12px; border-right: 1px solid var(--line); overflow-y: auto; }
  .side button { border: 0; background: none; text-align: left; min-height: 36px; padding: 0 12px; border-radius: var(--r-sm); font-weight: 500; color: var(--text-2); white-space: nowrap; }
  .side button:hover { color: var(--text); background: var(--surface-2); }
  .side button[aria-selected='true'] { background: var(--surface-3); color: var(--text); }
  .pane { overflow-y: auto; padding: 24px; display: grid; gap: 24px; align-content: start; }
  .pane > :global(section) { display: grid; gap: 16px; padding-bottom: 24px; border-bottom: 1px solid var(--line); min-width: 0; }
  .pane > :global(section:last-child) { border-bottom: 0; padding-bottom: 0; }
  .pane :global(section > *) { min-width: 0; }
  .pane > section.g2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .row { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; align-items: start; }
  .code { margin: 0; padding: 12px; background: var(--surface-2); border-radius: var(--r-sm); font: 12px/1.5 var(--mono); overflow-x: auto; white-space: pre; }
  .navlist { list-style: none; margin: 0; padding: 0; }
  .navlist li { display: grid; grid-template-columns: 20px minmax(0, 1fr) 36px 36px auto; align-items: center; gap: 8px; min-height: 44px; border-bottom: 1px solid var(--line); }
  .navlist li:last-child { border-bottom: 0; }
  .navlist li.off span { color: var(--text-3); }
  .dn { display: grid; transform: rotate(180deg); }
  .vis { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--text-2); }
  .path { overflow-wrap: anywhere; color: var(--text-2); }
  .lnk { border: 0; background: none; padding: 0; color: inherit; text-decoration: underline; text-underline-offset: 3px; }
  .bk { display: grid; gap: 12px; }
  .row1 { display: flex; gap: 8px; } .row1 input { flex: 1; min-width: 0; }
  .row2 { display: grid; grid-template-columns: 1fr 140px auto; gap: 12px; align-items: end; }
  @media screen and (max-width: 720px) {
    .wrap { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); height: calc(100dvh - 80px); }
    .side { display: flex; gap: 4px; padding: 8px 12px; border-right: 0; border-bottom: 1px solid var(--line); overflow-x: auto; scrollbar-width: none; }
    .side button { flex: none; } .pane { padding: 16px; }
  }
  @media screen and (max-width: 560px) { .row, .pane > section.g2 { grid-template-columns: minmax(0, 1fr); } .row2 { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } .row2 > .btn { grid-column: 1 / -1; } }
</style>
