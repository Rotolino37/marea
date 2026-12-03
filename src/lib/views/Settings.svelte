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
  import { moveNav, parseNav, toggleNav, NAV_DEFAULT, type NavId } from '../core/nav';
  import { NAV_ITEMS } from '../ui/navItems';

  const nav = $derived(parseNav(app.settings.nav));
  const saveNav = (p: { order: NavId[]; hidden: NavId[] }) => app.saveSetting('nav', JSON.stringify(p));
  function openImport() { app.settingsOpen = false; location.hash = '#/import'; }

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

<Dialog bind:open={app.settingsOpen} title={t("Impostazioni")}>
  <section>
    <h3>{t("Importa movimenti")}</h3>
    <p class="hint">{t("Excel o CSV di qualsiasi banca o broker. I movimenti già presenti vengono riconosciuti e saltati.")}</p>
    <div class="btns"><button class="btn primary" onclick={openImport}><Icon name="upload" size={15} />{t("Importa un estratto conto")}</button></div>
  </section>
  <section>
    <h3>{t("Menu laterale")}</h3>
    <p class="hint">{t("Ordine e visibilità delle sezioni. La panoramica resta sempre visibile.")}</p>
    <ul class="navlist">
      {#each nav.order as id, i (id)}
        {@const it = NAV_ITEMS[id]}
        {@const off = nav.hidden.includes(id)}
        <li class:off>
          <Icon name={it.icon} size={15} /><span>{t(it.label)}</span>
          <button class="icon-btn" aria-label={t('Sposta su')} disabled={i === 0} onclick={() => saveNav(moveNav(nav, id, -1))}><Icon name="up" size={14} /></button>
          <button class="icon-btn" aria-label={t('Sposta giù')} disabled={i === nav.order.length - 1} onclick={() => saveNav(moveNav(nav, id, 1))}><span class="dn"><Icon name="up" size={14} /></span></button>
          <label class="vis"><input type="checkbox" checked={!off} disabled={id === 'overview'} onchange={() => saveNav(toggleNav(nav, id))} />{t('Visibile')}</label>
        </li>
      {/each}
    </ul>
    <div class="btns"><button class="btn" onclick={() => saveNav(NAV_DEFAULT)}>{t('Ripristina')}</button></div>
  </section>
  <section>
    <h3>{t("Calcoli")}</h3>
    <div class="row">
      <div class="field"><label for="tax">{t("Aliquota sulle plusvalenze (%)")}</label><input id="tax" type="text" inputmode="decimal" bind:value={tax} onchange={saveTax} /><span class="hint">{t("In Italia il 26% per ETF e azioni, 12,5% per i titoli di Stato.")}</span></div>
      <div class="field"><span class="label">{t("Valuta di visualizzazione")}</span>
        <div class="seg">{#each ['EUR', 'USD'] as c}<button aria-pressed={app.displayCurrency === c} onclick={() => app.saveSetting('display_currency', c)}>{c}</button>{/each}</div></div>
    </div>
  </section>
  <section>
    <h3>{t("Prezzi")}</h3>
    <label class="check"><input type="checkbox" checked={app.preferExchange} onchange={(e) => app.saveSetting('prefer_exchange', e.currentTarget.checked ? '1' : '0')} />
      <span><b>{t("Usa la borsa di acquisto quando possibile")}</b><span class="hint">{t("Per i titoli di Milano il prezzo arriva dalla scheda di Borsa Italiana (con l'ISIN); se non risponde, da Yahoo Finance.")}</span></span></label>
  </section>
  <section>
    <h3>{t("Lingua")}</h3>
    <label class="sr" for="lang">{t("Lingua")}</label>
    <select id="lang" value={i18n.auto ? 'auto' : i18n.lang} onchange={(e) => i18n.set(e.currentTarget.value as Lang | 'auto')}>
      <option value="auto">{t("Come il sistema")} ({LANGS.find((l) => l.id === systemLang())?.name})</option>
      {#each LANGS as l}<option value={l.id}>{l.name}</option>{/each}
    </select>
  </section>
  <section>
    <h3>{t("Aspetto")}</h3>
    <div class="seg">{#each [['system', tk('Come il sistema')], ['light', tk('Chiaro')], ['dark', tk('Scuro')]] as [k, l]}<button aria-pressed={theme === k} onclick={() => setTheme(k)}>{t(l)}</button>{/each}</div>
  </section>
  <section>
    <h3>{t("Dati")}</h3>
    {#if isTauri()}
      <p class="hint">{t("I dati restano sul tuo computer, in questo file:")} <span class="num path">{path}</span>. {t("Prima di ogni aggiornamento dello schema ne salvo una copia nella cartella “backups”.")}</p>
      <div class="btns"><button class="btn" onclick={openFolder}><Icon name="folder" size={15} />{t("Apri la cartella")}</button>{#if !app.protected}<button class="btn" onclick={exportDb}><Icon name="download" size={15} />{t("Salva una copia")}</button>{/if}</div>
      <div class="bk">
        <div class="field"><span class="label">{t("Copie automatiche")}</span>
          <div class="row1"><input type="text" readonly value={app.settings.backup_dir || ''} placeholder={t("Nessuna cartella scelta")} /><button class="btn" onclick={pickBackupDir}><Icon name="folder" size={15} />{t("Scegli")}</button></div>
          <span class="hint">{t("Per esempio una cartella di OneDrive o del NAS. Con i dati cifrati le copie restano cifrate.")}</span></div>
        {#if app.settings.backup_dir}
          <div class="row2">
            <div class="field"><label for="be">{t("Frequenza")}</label><select id="be" value={app.settings.backup_every || 'day'} onchange={(e) => app.saveSetting('backup_every', e.currentTarget.value)}>
              <option value="start">{t("A ogni avvio")}</option><option value="day">{t("Una volta al giorno")}</option><option value="week">{t("Una volta alla settimana")}</option></select></div>
            <div class="field"><label for="bkk">{t("Copie da tenere")}</label><input id="bkk" type="number" min="1" max="200" value={app.settings.backup_keep || '10'} onchange={(e) => app.saveSetting('backup_keep', e.currentTarget.value)} /></div>
            <button class="btn" onclick={() => app.autoBackup(true)}><Icon name="download" size={15} />{t("Copia ora")}</button>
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
  <Translation />
  {#if isServer()}<Account /><MailCard />{:else}<Security />
  <Alerts />
  <section>
    <h3>{t("Connettore AI (MCP)")}</h3>
    {#if app.protected}<p class="hint">{t("Con i dati cifrati il connettore è disattivato: scriverebbe una copia in chiaro del portafoglio.")}</p>{:else}
    <label class="check"><input type="checkbox" checked={mcpOn} disabled={!isTauri()} onchange={(e) => toggleMcp(e.currentTarget.checked)} />
      <span><b>{t("Permetti agli assistenti AI sul tuo computer di leggere il portafoglio")}</b><span class="hint">{t("Solo in locale e in sola lettura: Marea scrive una fotografia dei dati nella sua cartella e l'assistente (Claude Desktop, LM Studio, altri client MCP) la legge avviando Marea in modalità connettore. Niente passa da internet, salvo ciò che l'assistente stesso invia al suo modello.")}</span></span></label>
    {#if mcpOn && isTauri()}
      <div class="btns">
        <button class="btn primary" onclick={addToClaude}><Icon name="link" size={15} />{mcp?.installed ? t("Aggiorna in Claude Desktop") : t("Aggiungi a Claude Desktop")}</button>
        <button class="btn" onclick={copySnippet}><Icon name="file" size={15} />{t("Copia configurazione")}</button>
      </div>
      <pre class="code">{snippet}</pre>
      <p class="hint">{t("Strumenti disponibili: riepilogo, posizioni, singola posizione, movimenti con filtri, andamento, simulazione PAC.")}</p>
    {:else if !isTauri()}
      <p class="hint">{t("Disponibile nell'app installata.")}</p>
    {/if}
    {/if}
  </section>{/if}
  <section>
    <h3>{t("Aiuto")}</h3>
    {#if !isServer()}<label class="check"><input type="checkbox" checked={app.betaUpdates} onchange={(e) => app.saveSetting('beta_updates', e.currentTarget.checked ? '1' : '0')} />
      <span><b>{t("Ricevi anche le versioni beta")}</b><span class="hint">{t("Le beta arrivano prima, con le novità ancora in prova. Se la togli, ti propongo solo le versioni stabili.")}</span></span></label>{/if}
    <div class="btns">
      <button class="btn" onclick={() => { app.settingsOpen = false; app.tourOpen = true; }}><Icon name="help" size={15} />{t("Rivedi il tutorial")}</button>
      {#if !isServer()}<button class="btn" onclick={() => app.checkUpdate(true)}><Icon name="refresh" size={15} />{t("Controlla aggiornamenti")}</button>{/if}
      <button class="btn" onclick={() => openExternal(`https://github.com/${RELEASES_REPO}`)}><Icon name="external" size={15} />{t("Pagina del progetto")}</button>
    </div>
    <p class="hint">Marea {app.version} · {t('licenza MIT')}</p>
  </section>
</Dialog>

<style>
  section { display: grid; gap: 10px; padding-bottom: 16px; border-bottom: 1px solid var(--line); }
  section:last-child { border-bottom: 0; padding-bottom: 0; }
  h3 { font-size: 13px; color: var(--text-2); }
  .row { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; align-items: start; }
  .row .field { align-content: start; }
  .code { margin: 0; padding: 10px 12px; background: var(--surface-2); border: 1px solid var(--line); border-radius: var(--r-sm); font: 12px/1.5 ui-monospace, Consolas, monospace; overflow-x: auto; white-space: pre; }
  .check { display: flex; gap: 10px; align-items: flex-start; }
  .check input { margin-top: 3px; width: 16px; height: 16px; accent-color: var(--accent); }
  .check span { display: grid; gap: 2px; }
  .check b { font-weight: 580; }
  .btns { display: flex; gap: 8px; flex-wrap: wrap; }
  .navlist { list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: var(--r); }
  .navlist li { display: grid; grid-template-columns: 20px minmax(0, 1fr) 30px 30px 96px; align-items: center; gap: 8px; padding: 6px 10px; border-bottom: 1px solid var(--line); font-size: 13.5px; }
  .navlist li:last-child { border-bottom: 0; }
  .navlist li.off span { color: var(--text-3); }
  .navlist .icon-btn { width: 30px; height: 30px; display: grid; place-items: center; border: 0; background: transparent; color: var(--text-2); border-radius: var(--r-sm); }
  .navlist .icon-btn:hover:not(:disabled) { background: var(--surface-2); color: var(--text); }
  .navlist .icon-btn:disabled { opacity: 0.35; }
  .dn { display: grid; transform: rotate(180deg); }
  .vis { display: flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--text-2); justify-self: end; }
  .vis input { accent-color: var(--accent); }
  .path { word-break: break-all; color: var(--text-2); }
  #lang { justify-self: start; min-width: 280px; }
  .bk { display: grid; gap: 10px; margin-top: 4px; }
  .row1 { display: flex; gap: 8px; }
  .row1 input { flex: 1; }
  .row2 { display: grid; grid-template-columns: 1fr 140px auto; gap: 12px; align-items: end; }
  section > * { min-width: 0; }
  @media screen and (max-width: 560px) { .row { grid-template-columns: minmax(0, 1fr); } #lang { min-width: 0; width: 100%; } .row2 { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } .row2 > .btn { grid-column: 1 / -1; } }
</style>
