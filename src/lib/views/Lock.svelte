<script lang="ts">
  import { app } from '../stores/app.svelte';
  import { t } from '../i18n/index.svelte';
  import Logo from '../ui/Logo.svelte';
  import Icon from '../ui/Icon.svelte';

  const h = $derived(app.vault!);
  let user = $state('');
  let pass = $state('');
  let code = $state('');
  let recovery = $state('');
  let mode = $state<'password' | 'recovery'>('password');
  let busy = $state(false);
  let error = $state('');
  let fails = $state(0);
  let waitUntil = $state(0);
  let now = $state(Date.now());
  let hello = $state(false);
  let passEl = $state<HTMLInputElement | null>(null);

  $effect(() => { const i = setInterval(() => (now = Date.now()), 500); return () => clearInterval(i); });
  $effect(() => { import('../data/vault').then((v) => v.helloAvailable()).then((x) => (hello = x && !!h.hello)); });
  $effect(() => { user = h.user; queueMicrotask(() => passEl?.focus()); });
  const wait = $derived(Math.max(0, Math.ceil((waitUntil - now) / 1000)));

  async function run(fn: () => Promise<Uint8Array>) {
    if (busy || wait) return;
    busy = true; error = '';
    try {
      const dek = await fn();
      pass = ''; code = ''; recovery = '';
      await app.unlock(dek);
      if (mode === 'recovery') app.toast(t('Sbloccato con il codice di recupero: imposta una nuova password nelle impostazioni.'));
    } catch (e) {
      const err = e as { code?: string; message?: string };
      if (err.code === 'credentials' || err.code === 'totp' || err.code === 'recovery') {
        fails++;
        // attese crescenti dopo 3 tentativi sbagliati
        if (fails >= 3) waitUntil = Date.now() + Math.min(300, 2 ** (fails - 2)) * 1000;
      }
      if (err.code === 'credentials') { pass = ''; queueMicrotask(() => passEl?.focus()); }
      if (err.code === 'totp') code = '';
      error = err.code === 'cancelled' ? t('Accesso annullato o non riuscito.') + (err.message ? ` ${err.message}` : '') : t(err.message || String(e));
    } finally { busy = false; }
  }
  const v = () => import('../data/vault');
  const byPassword = () => run(async () => (await v()).unlockPassword(h, user, pass, code));
  const byRecovery = () => run(async () => (await v()).unlockRecovery(h, recovery));
  const byHello = () => run(async () => (await v()).unlockHello(h, t('Sblocca Marea')));
  const byOidc = () => run(async () => (await v()).unlockOidc(h));
</script>

<main class="lock">
  <div class="box">
    <div class="brand"><Logo size={44} /><div><h1>Marea</h1><p class="muted">{t('I tuoi dati sono cifrati. Accedi per aprirli.')}</p></div></div>

    {#if mode === 'password'}
      <form onsubmit={(e) => { e.preventDefault(); byPassword(); }}>
        <div class="field"><label for="lu">{t('Nome utente')}</label><input id="lu" type="text" autocomplete="username" bind:value={user} /></div>
        <div class="field"><label for="lp">{t('Password')}</label><input id="lp" type="password" autocomplete="current-password" bind:value={pass} bind:this={passEl} /></div>
        {#if h.totp}
          <div class="field"><label for="lc">{t('Codice dell’app di autenticazione')}</label><input id="lc" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="123456" bind:value={code} /></div>
        {/if}
        <button class="btn primary wide" type="submit" disabled={busy || !!wait || !pass}>{busy ? t('Verifica in corso…') : wait ? t('Riprova fra {n} s', { n: wait }) : t('Sblocca')}</button>
      </form>
      {#if hello || h.oidc}
        <div class="or"><span>{t('oppure')}</span></div>
        <div class="alt">
          {#if hello}<button class="btn wide" onclick={byHello} disabled={busy}><Icon name="shield" size={16} />{t('Windows Hello')}</button>{/if}
          {#if h.oidc}<button class="btn wide" onclick={byOidc} disabled={busy}><Icon name="link" size={16} />{t('Accedi con {x}', { x: new URL(h.oidc.issuer).host })}</button>{/if}
        </div>
      {/if}
      <button class="lnk" onclick={() => { mode = 'recovery'; error = ''; }}>{t('Hai perso password o app di autenticazione? Usa il codice di recupero')}</button>
    {:else}
      <form onsubmit={(e) => { e.preventDefault(); byRecovery(); }}>
        <div class="field"><label for="lr">{t('Codice di recupero')}</label><input id="lr" type="text" class="num" placeholder="XXXXX-XXXXX-XXXXX-…" bind:value={recovery} /></div>
        <button class="btn primary wide" type="submit" disabled={busy || !!wait || recovery.length < 20}>{busy ? t('Verifica in corso…') : wait ? t('Riprova fra {n} s', { n: wait }) : t('Sblocca')}</button>
      </form>
      <button class="lnk" onclick={() => { mode = 'password'; error = ''; }}>{t('Torna all’accesso con password')}</button>
    {/if}
    {#if error}<p class="err" role="alert"><Icon name="alert" size={15} />{error}</p>{/if}
  </div>
</main>

<style>
  .lock { height: 100vh; display: grid; place-items: center; background: radial-gradient(1200px 600px at 50% -10%, color-mix(in oklab, var(--accent) 10%, transparent), transparent), var(--bg); }
  .box { width: min(400px, calc(100vw - 32px)); background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-lg); padding: 28px; display: grid; gap: 16px; box-shadow: var(--shadow); animation: rise 0.4s var(--ease); }
  .brand { display: flex; gap: 14px; align-items: center; }
  .brand h1 { font-size: 22px; }
  .brand p { font-size: 13px; margin-top: 2px; }
  form { display: grid; gap: 12px; }
  .wide { width: 100%; justify-content: center; min-height: 40px; }
  .or { display: flex; align-items: center; gap: 10px; color: var(--text-3); font-size: 12px; }
  .or::before, .or::after { content: ''; flex: 1; border-top: 1px solid var(--line); }
  .alt { display: grid; gap: 8px; }
  .lnk { border: 0; background: none; color: var(--accent); font-size: 12.5px; text-align: center; cursor: pointer; padding: 2px; }
  .err { display: flex; gap: 8px; align-items: flex-start; color: var(--loss); font-size: 13px; background: color-mix(in oklab, var(--loss) 10%, transparent); border-radius: var(--r-sm); padding: 9px 11px; }
</style>
