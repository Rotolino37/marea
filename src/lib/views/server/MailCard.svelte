<script lang="ts">
  import { api } from '../../platform';
  import { app } from '../../stores/app.svelte';
  import { i18n, t } from '../../i18n/index.svelte';
  import Icon from '../../ui/Icon.svelte';

  interface M { enabled: boolean; to: string; day: number; lastSent: string | null; lastError: string | null; snapshotAt: string | null }
  let available = $state<boolean | null>(null);
  let m = $state<M>({ enabled: false, to: '', day: 1, lastSent: null, lastError: null, snapshotAt: null });
  let busy = $state(false);
  let err = $state('');
  async function load() {
    try { const d = await api<{ available: boolean; mail: M | null }>('/api/account/mail'); available = d.available; if (d.mail) m = d.mail; } catch { available = false; }
  }
  $effect(() => { if (app.settingsOpen) load(); });
  const days = $derived(Array.from({ length: 7 }, (_, i) => ({ i, n: new Intl.DateTimeFormat(i18n.lang, { weekday: 'long' }).format(new Date(Date.UTC(2024, 0, 7 + i))) })).slice(1).concat([{ i: 0, n: new Intl.DateTimeFormat(i18n.lang, { weekday: 'long' }).format(new Date(Date.UTC(2024, 0, 7))) }]));
  async function run(f: () => Promise<void>) { busy = true; err = ''; try { await f(); } catch (e) { err = (e as Error).message; } finally { busy = false; } }
  const save = (enabled = m.enabled) => run(async () => {
    await api('/api/account/mail', { method: 'PUT', body: { enabled, to: m.to.trim(), day: m.day, lang: i18n.lang } });
    m.enabled = enabled;
    await app.saveSetting('mail_report', enabled ? '1' : '0');
    app.toast(enabled ? t('Email settimanale attiva.') : t('Email settimanale disattivata.'), 'ok');
    await load();
  });
  const test = () => run(async () => { await api('/api/account/mail/test', { method: 'POST', body: {} }); app.toast(t('Riepilogo inviato a {x}.', { x: m.to }), 'ok'); await load(); });
  const when = (s: string | null) => (s ? new Date(s).toLocaleString(i18n.lang, { dateStyle: 'medium', timeStyle: 'short' }) : '–');
</script>

{#if available !== null}
  <section>
    <h3>{t('Email settimanale')}</h3>
    {#if !available}
      <p class="hint">{t('L’amministratore non ha ancora configurato un server di posta.')}</p>
    {:else}
      <p class="hint">{t('Ogni settimana un riepilogo con valore, variazione della settimana e posizioni. Per prepararlo il server legge un riassunto del portafoglio (titoli, quantità, prezzi medi, liquidità) che Marea gli invia solo mentre questa opzione è attiva; i movimenti restano cifrati.')}</p>
      <div class="row">
        <div class="field"><label for="mt">{t('Indirizzo email')}</label><input id="mt" type="email" bind:value={m.to} autocomplete="email" /></div>
        <div class="field"><label for="md">{t('Giorno')}</label>
          <select id="md" bind:value={m.day}>{#each days as d}<option value={d.i}>{d.n}</option>{/each}</select><span class="hint">{t('Arriva dalle 8 del mattino, ora del server.')}</span></div>
      </div>
      {#if err}<div class="banner bad"><Icon name="alert" /><div>{err}</div></div>{/if}
      <div class="btns">
        {#if m.enabled}
          <button class="btn" disabled={busy || !m.to.includes('@')} onclick={() => save(true)}>{t('Salva')}</button>
          <button class="btn" disabled={busy || !m.snapshotAt} onclick={test}><Icon name="send" size={15} />{t('Invia ora')}</button>
          <button class="btn ghost" disabled={busy} onclick={() => save(false)}>{t('Disattiva')}</button>
        {:else}
          <button class="btn primary" disabled={busy || !m.to.includes('@')} onclick={() => save(true)}><Icon name="mail" size={15} />{t('Attiva')}</button>
        {/if}
      </div>
      {#if m.enabled}
        <p class="hint">{t('Ultimo invio: {a} · riepilogo aggiornato: {b}', { a: when(m.lastSent), b: m.snapshotAt ? when(m.snapshotAt) : t('in attesa, tra pochi secondi') })}</p>
        {#if m.lastError}<p class="hint warnt">{t('Ultimo errore: {e}', { e: m.lastError })}</p>{/if}
      {/if}
    {/if}
  </section>
{/if}

<style>
  .row { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 14px; margin-top: 10px; }
  .field { display: grid; gap: 6px; } .field input, .field select { min-height: 36px; }
  .btns { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
  .warnt { color: var(--loss); }
  @media (max-width: 560px) { .row { grid-template-columns: 1fr; } }
</style>
