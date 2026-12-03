<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '../../platform';
  import { app } from '../../stores/app.svelte';
  import { t } from '../../i18n/index.svelte';
  import Icon from '../../ui/Icon.svelte';

  interface C { host: string; port: number; security: 'tls' | 'starttls' | 'none'; user: string; from: string; hasPass?: boolean }
  let c = $state<C>({ host: '', port: 587, security: 'starttls', user: '', from: '' });
  let saved = $state<C | null>(null);
  let pass = $state('');
  let to = $state('');
  let busy = $state(false);
  let err = $state('');
  onMount(async () => { try { const d = await api<C | null>('/api/admin/smtp'); if (d) { c = { ...d }; saved = d; } } catch {} });
  const PORTS: Record<C['security'], number> = { tls: 465, starttls: 587, none: 25 };
  async function run(f: () => Promise<void>) { busy = true; err = ''; try { await f(); } catch (e) { err = (e as Error).message; } finally { busy = false; } }
  const save = () => run(async () => { const d = await api<C>('/api/admin/smtp', { method: 'PUT', body: { ...c, pass } }); saved = d; c = { ...d }; pass = ''; app.toast(t('Server di posta salvato.'), 'ok'); });
  const clear = () => run(async () => { await api('/api/admin/smtp', { method: 'PUT', body: { clear: true } }); saved = null; c = { host: '', port: 587, security: 'starttls', user: '', from: '' }; app.toast(t('Email disattivate.')); });
  const test = () => run(async () => { await api('/api/admin/smtp/test', { method: 'POST', body: { to } }); app.toast(t('Email di prova inviata a {x}.', { x: to }), 'ok'); });
</script>

<section class="card narrow">
  <div class="card-h"><div><h2>{t('Server di posta')}</h2><p class="hint">{t('Serve per l’email settimanale con il riepilogo del portafoglio, che ogni utente può attivare nelle sue impostazioni.')}</p></div>
    {#if saved}<span class="tag ok">{t('Attivo')}</span>{/if}</div>
  <form class="card-b grid" onsubmit={(e) => { e.preventDefault(); save(); }}>
    <div class="g3">
      <div class="field wide"><label for="sh">{t('Server SMTP')}</label><input id="sh" type="text" bind:value={c.host} placeholder="smtp.example.com" autocomplete="off" spellcheck="false" /></div>
      <div class="field"><label for="ss">{t('Sicurezza')}</label>
        <select id="ss" bind:value={c.security} onchange={() => (c.port = PORTS[c.security])}>
          <option value="starttls">STARTTLS</option><option value="tls">TLS</option><option value="none">{t('Nessuna (solo rete locale)')}</option>
        </select></div>
      <div class="field"><label for="sp">{t('Porta')}</label><input id="sp" type="number" min="1" max="65535" bind:value={c.port} /></div>
    </div>
    <div class="g2">
      <div class="field"><label for="su">{t('Utente')}</label><input id="su" type="text" bind:value={c.user} autocomplete="off" spellcheck="false" /></div>
      <div class="field"><label for="sw">{t('Password')}</label><input id="sw" type="password" bind:value={pass} autocomplete="new-password" placeholder={saved?.hasPass ? t('invariata') : ''} /></div>
      <div class="field wide2"><label for="sf">{t('Mittente')}</label><input id="sf" type="text" bind:value={c.from} placeholder="Marea <marea@example.com>" spellcheck="false" /><span class="hint">{t('L’indirizzo deve essere autorizzato dal server di posta.')}</span></div>
    </div>
    {#if err}<div class="banner bad"><Icon name="alert" /><div>{err}</div></div>{/if}
    <div class="row2">
      <button class="btn primary" type="submit" disabled={busy || !c.host || !c.from}>{t('Salva')}</button>
      {#if saved}<button class="btn ghost" type="button" disabled={busy} onclick={clear}>{t('Disattiva')}</button>{/if}
    </div>
    {#if saved}
      <div class="test">
        <input type="email" bind:value={to} placeholder={t('Indirizzo per la prova')} aria-label={t('Indirizzo per la prova')} />
        <button class="btn" type="button" disabled={busy || !to.includes('@')} onclick={test}><Icon name="send" size={15} />{t('Invia una prova')}</button>
      </div>
    {/if}
  </form>
</section>

<style>
  .narrow { max-width: 760px; }
  .grid { display: grid; gap: 14px; }
  .row2 { display: flex; gap: 8px; flex-wrap: wrap; }
  .card-h { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
  .card-h p { margin: 4px 0 0; }
  .g3 { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) 110px; gap: 14px; }
  .g2 { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
  .wide2 { grid-column: 1 / -1; }
  .test { display: flex; gap: 8px; border-top: 1px solid var(--line); padding-top: 14px; }
  .test input { flex: 1; min-height: 36px; }
  @media (max-width: 640px) { .g3, .g2 { grid-template-columns: 1fr; } }
</style>
