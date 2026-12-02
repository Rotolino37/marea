<script lang="ts">
  import { app } from '../stores/app.svelte';
  import { t } from '../i18n/index.svelte';
  import Dialog from '../ui/Dialog.svelte';
  import Icon from '../ui/Icon.svelte';
  import { openExternal } from '../ui/external';

  let busy = $state(false);
  let err = $state<string | null>(null);
  const u = $derived(app.update);
  const auto = $derived(!!u?.asset && /setup\.exe$/i.test(u.asset));

  async function later() {
    if (u) await app.saveSetting('update_dismissed', u.version);
    app.updateOpen = false;
  }
  async function install() {
    if (!u) return;
    if (!auto) { await openExternal(u.asset || u.url); return; }
    busy = true; err = null;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('install_update', { url: u.asset });
    } catch (e) { err = String(e); busy = false; }
  }
</script>

<Dialog bind:open={app.updateOpen} title={u ? t('Marea {v} è disponibile', { v: u.version }) : ''}>
  {#if u}
    <p class="muted">{t('Stai usando la versione {v}. I tuoi dati restano dove sono: prima di aggiornare lo schema del database ne salvo una copia.', { v: app.version })}</p>
    {#if u.notes}<div class="notes"><span class="label">{t('Novità')}</span><pre>{u.notes}</pre></div>{/if}
    {#if auto}<p class="hint">{t('Scarico il programma di installazione dalla pagina ufficiale del progetto su GitHub, lo avvio e Marea si riapre a installazione finita. Windows potrebbe chiederti di confermare.')}</p>
    {:else}<p class="hint">{t('Si apre la pagina di download: scarica il file per il tuo sistema e installalo sopra la versione attuale.')}</p>{/if}
    {#if err}<div class="banner bad"><Icon name="alert" /><div>{t('Aggiornamento non riuscito: {e}', { e: err })} <button class="link" onclick={() => openExternal(u!.url)}>{t('Apri la pagina della versione')}</button></div></div>{/if}
  {/if}
  {#snippet footer()}
    <button class="btn" onclick={later} disabled={busy}>{t('Più tardi')}</button>
    <button class="btn primary" onclick={install} disabled={busy}><Icon name="download" size={15} />{busy ? t('Scarico l’aggiornamento…') : auto ? t('Aggiorna ora') : t('Scarica')}</button>
  {/snippet}
</Dialog>

<style>
  .notes { display: grid; gap: 6px; }
  pre { margin: 0; white-space: pre-wrap; font: 13px/1.55 var(--font); background: var(--surface-2); border: 1px solid var(--line); border-radius: var(--r); padding: 12px 14px; max-height: 220px; overflow: auto; }
  .link { border: 0; background: none; color: var(--accent-2); text-decoration: underline; padding: 0; }
</style>
