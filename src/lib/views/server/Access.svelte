<script lang="ts">
  // Schermate di accesso della versione server: configurazione iniziale, login, sblocco, invito, recupero.
  import { onMount } from 'svelte';
  import { app } from '../../stores/app.svelte';
  import { access, type Enroll } from '../../stores/access.svelte';
  import { passwordProblem } from '../../core/accountcrypto';
  import { t, tk } from '../../i18n/index.svelte';
  import Logo from '../../ui/Logo.svelte';
  import Icon from '../../ui/Icon.svelte';
  import TotpSetup from '../../ui/TotpSetup.svelte';

  let { reauth = false }: { reauth?: boolean } = $props();

  type Screen = 'loading' | 'setup' | 'login' | 'unlock' | 'invite' | 'recover' | 'error';
  let screen = $state<Screen>('loading');
  let step = $state(1);
  let busy = $state(false);
  let error = $state('');
  let fatal = $state('');

  let token = $state('');
  let username = $state('');
  let pass = $state('');
  let pass2 = $state('');
  let code = $state('');
  let recovery = $state('');
  let enroll = $state<Enroll | null>(null);
  let invite = $state<Awaited<ReturnType<typeof access.inviteInfo>> | null>(null);
  let shownRecovery = $state('');
  let savedRecovery = $state(false);
  let pending: Parameters<typeof app.enterServer>[0] | null = null;
  let first = $state<HTMLInputElement | null>(null);

  const inviteToken = () => /^#\/invite\/([A-Za-z0-9_-]{20,})$/.exec(location.hash)?.[1] || '';

  async function boot() {
    error = ''; step = 1;
    try {
      const s = await access.refresh();
      if (reauth) { screen = 'login'; username = s.session?.username || app.serverUser || ''; return; }
      const it = inviteToken();
      if (s.setup) { screen = 'setup'; return; }
      if (it) {
        token = it;
        invite = await access.inviteInfo(it).catch((e) => { fatal = t((e as Error).message); return null; });
        screen = invite ? 'invite' : 'error';
        username = invite?.username || '';
        return;
      }
      screen = s.session ? 'unlock' : 'login';
      username = s.session?.username || '';
    } catch (e) { fatal = t((e as Error).message); screen = 'error'; }
    queueMicrotask(() => first?.focus());
  }
  onMount(() => {
    boot();
    // link di invito aperto nella stessa scheda (cambia solo l'hash)
    const on = () => { if (!reauth && inviteToken() && inviteToken() !== token) boot(); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  });

  async function run(fn: () => Promise<void>) {
    if (busy) return;
    busy = true; error = '';
    try { await fn(); }
    catch (e) {
      const err = e as { code?: string; message?: string; status?: number };
      error = t(err.message || String(e));
      if (err.code === 'credentials' || err.code === 'totp') code = '';
      if (err.code === 'auth') { await access.refresh(); screen = 'login'; }
    } finally { busy = false; }
  }
  function checkNewPassword(user: string) {
    const p = passwordProblem(pass, user);
    if (p) throw new Error(tk(p));
    if (pass !== pass2) throw new Error(tk('Le due password non coincidono.'));
  }
  async function done(o: Parameters<typeof app.enterServer>[0]) {
    pass = ''; pass2 = ''; code = ''; recovery = ''; token = '';
    if (location.hash.startsWith('#/invite/')) history.replaceState(null, '', location.pathname + '#/');
    await access.refresh();
    await app.enterServer(o);
  }

  // ----- prima configurazione -----
  const setup1 = () => run(async () => {
    enroll = await access.setupStart(token.trim(), username.trim().toLowerCase());
    step = 2;
  });
  const setup2 = () => run(async () => { checkNewPassword(username); step = 3; });
  const setup3 = () => run(async () => {
    const r = await access.setupFinish(token.trim(), enroll!.ticket, pass, code);
    await done({ role: r.role, username: r.username });
  });

  // ----- accesso -----
  const login = () => run(async () => {
    const o = await access.login(username, pass, code);
    if (reauth) {
      if (o.username !== app.serverUser) throw new Error(tk('Accedi con lo stesso account di prima.'));
      pass = ''; code = '';
      access.reauth = false;
      await app.db?.persist?.();
      app.toast(t('Accesso rinnovato: modifiche salvate.'), 'ok');
      return;
    }
    await done(o);
  });
  const unlock = () => run(async () => { await done(await access.unlock(pass)); });
  const logout = () => run(async () => { await access.logout(); await access.refresh(); screen = 'login'; username = ''; pass = ''; });

  // ----- invito o nuova registrazione del TOTP -----
  const invite1 = () => run(async () => {
    if (invite!.kind === 'invite') checkNewPassword(invite!.username);
    enroll = await access.inviteStart(token, invite!.kind, pass, invite!.kdf);
    step = 2;
  });
  const invite2 = () => run(async () => {
    if (invite!.kind === 'invite') {
      const r = await access.inviteFinish(token, enroll!.ticket, code, pass);
      pending = r.opened; shownRecovery = r.recovery || ''; savedRecovery = false; step = 3;
      pass = ''; pass2 = '';
    } else {
      await access.inviteFinish(token, enroll!.ticket, code);
      await access.refresh();
      await done(await access.unlock(pass));
    }
  });
  const invite3 = () => run(async () => { if (pending) await done(pending); });

  // ----- recupero -----
  const recover = () => run(async () => {
    checkNewPassword(username);
    const o = await access.recover(username, recovery, code, pass);
    app.toast(t('Password reimpostata. Conserva il codice di recupero: resta valido.'), 'ok');
    await done(o);
  });

  async function copyRecovery() { try { await navigator.clipboard.writeText(shownRecovery); app.toast(t('Codice copiato.'), 'ok'); } catch { /* */ } }
  function downloadRecovery() {
    const blob = new Blob([`Marea - codice di recupero\nUtente: ${pending?.username}\nServer: ${location.origin}\n\n${shownRecovery}\n\nServe se dimentichi la password. Conservalo offline.\n`], { type: 'text/plain' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `marea-recupero-${pending?.username}.txt`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
</script>

<main class="access" class:overlay={reauth}>
  <div class="box">
    <div class="brand"><Logo size={40} /><div><h1>Marea</h1>
      <p class="muted">{screen === 'setup' ? t('Prima configurazione del server') : screen === 'invite' ? (invite?.kind === 'reenroll' ? t('Nuova app di autenticazione') : t('Crea il tuo accesso')) : screen === 'recover' ? t('Reimposta la password') : reauth ? t('Sessione scaduta: accedi di nuovo per salvare') : t('Portafoglio cifrato sul tuo server')}</p></div></div>

    {#if screen === 'loading'}
      <div class="bar"><i></i></div>

    {:else if screen === 'error'}
      <p class="err" role="alert"><Icon name="alert" size={15} />{fatal}</p>
      <button class="btn wide" onclick={() => { history.replaceState(null, '', location.pathname + '#/'); fatal = ''; boot(); }}>{t('Vai all’accesso')}</button>

    {:else if screen === 'setup'}
      <ol class="steps" aria-label={t('Passaggi')}>
        {#each [tk('Codice'), tk('Password'), tk('Verifica')] as s, i}<li class:on={step === i + 1} class:done={step > i + 1}><span>{i + 1}</span>{t(s)}</li>{/each}
      </ol>
      {#if step === 1}
        <form onsubmit={(e) => { e.preventDefault(); setup1(); }}>
          <p class="hint">{t('Il codice di prima configurazione è nel file setup.txt della cartella dati del server. Con Docker: docker exec marea cat /data/setup.txt. Su Proxmox: pct exec <ID> -- cat /var/lib/marea/setup.txt.')}</p>
          <div class="field"><label for="st">{t('Codice di configurazione')}</label><input id="st" class="num" type="text" autocomplete="off" spellcheck="false" placeholder="XXXXXX-XXXXXX-XXXXXX-XXXXXX" bind:value={token} bind:this={first} /></div>
          <div class="field"><label for="su">{t('Nome utente dell’amministratore')}</label><input id="su" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" bind:value={username} />
            <span class="hint">{t('L’amministratore gestisce utenti e impostazioni e non vede i portafogli. Per il tuo portafoglio crei poi un utente a parte.')}</span></div>
          <button class="btn primary wide" type="submit" disabled={busy || token.trim().length < 20 || username.trim().length < 3}>{busy ? t('Verifica in corso…') : t('Continua')}</button>
        </form>
      {:else if step === 2}
        <form onsubmit={(e) => { e.preventDefault(); setup2(); }}>
          <input type="text" autocomplete="username" value={username} hidden readonly />
          <div class="field"><label for="sp">{t('Password')}</label><input id="sp" type="password" autocomplete="new-password" bind:value={pass} /><span class="hint">{t('Almeno 12 caratteri. Una frase di più parole è facile da ricordare e difficile da indovinare.')}</span></div>
          <div class="field"><label for="sp2">{t('Ripeti la password')}</label><input id="sp2" type="password" autocomplete="new-password" bind:value={pass2} /></div>
          <button class="btn primary wide" type="submit" disabled={busy || !pass || !pass2}>{t('Continua')}</button>
        </form>
      {:else}
        <form onsubmit={(e) => { e.preventDefault(); setup3(); }}>
          <TotpSetup otpauth={enroll!.otpauth} secret={enroll!.secret} bind:code />
          <button class="btn primary wide" type="submit" disabled={busy || code.replace(/\s/g, '').length !== 6}>{busy ? t('Verifica in corso…') : t('Crea l’amministratore')}</button>
        </form>
        <button class="lnk" onclick={() => (step = 2)}>{t('Indietro')}</button>
      {/if}

    {:else if screen === 'login'}
      <form onsubmit={(e) => { e.preventDefault(); login(); }}>
        <div class="field"><label for="lu">{t('Nome utente')}</label><input id="lu" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" bind:value={username} readonly={reauth} bind:this={first} /></div>
        <div class="field"><label for="lp">{t('Password')}</label><input id="lp" type="password" autocomplete="current-password" bind:value={pass} /></div>
        <div class="field"><label for="lc">{t('Codice dell’app di autenticazione')}</label><input id="lc" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="123456" bind:value={code} /></div>
        <button class="btn primary wide" type="submit" disabled={busy || !username || !pass || code.replace(/\s/g, '').length !== 6}>{busy ? t('Verifica in corso…') : t('Accedi')}</button>
      </form>
      {#if !reauth}<button class="lnk" onclick={() => { screen = 'recover'; error = ''; pass = ''; pass2 = ''; }}>{t('Password dimenticata? Usa il codice di recupero')}</button>{/if}

    {:else if screen === 'unlock'}
      <form onsubmit={(e) => { e.preventDefault(); unlock(); }}>
        <p class="hint">{t('Bentornato, {u}. La sessione è ancora attiva: inserisci la password per aprire i dati.', { u: username })}</p>
        <input type="text" autocomplete="username" value={username} hidden readonly />
        <div class="field"><label for="up">{t('Password')}</label><input id="up" type="password" autocomplete="current-password" bind:value={pass} bind:this={first} /></div>
        <button class="btn primary wide" type="submit" disabled={busy || !pass}>{busy ? t('Verifica in corso…') : t('Sblocca')}</button>
      </form>
      <button class="lnk" onclick={logout}>{t('Non sei {u}? Esci', { u: username })}</button>

    {:else if screen === 'invite' && invite}
      {#if step === 1}
        <form onsubmit={(e) => { e.preventDefault(); invite1(); }}>
          {#if invite.kind === 'invite'}
            <p class="hint">{t('Sei stato invitato come {u}. Scegli una password: cifra il tuo portafoglio nel browser e nessuno, nemmeno l’amministratore, può recuperarla.', { u: invite.username })}</p>
            <input type="text" autocomplete="username" value={invite.username} hidden readonly />
            <div class="field"><label for="ip">{t('Password')}</label><input id="ip" type="password" autocomplete="new-password" bind:value={pass} bind:this={first} /><span class="hint">{t('Almeno 12 caratteri. Una frase di più parole è facile da ricordare e difficile da indovinare.')}</span></div>
            <div class="field"><label for="ip2">{t('Ripeti la password')}</label><input id="ip2" type="password" autocomplete="new-password" bind:value={pass2} /></div>
          {:else}
            <p class="hint">{t('L’amministratore ha azzerato la verifica in due passaggi di {u}. Inserisci la password per registrare una nuova app di autenticazione.', { u: invite.username })}</p>
            <input type="text" autocomplete="username" value={invite.username} hidden readonly />
            <div class="field"><label for="rp">{t('Password')}</label><input id="rp" type="password" autocomplete="current-password" bind:value={pass} bind:this={first} /></div>
          {/if}
          <button class="btn primary wide" type="submit" disabled={busy || !pass}>{busy ? t('Verifica in corso…') : t('Continua')}</button>
        </form>
      {:else if step === 2}
        <form onsubmit={(e) => { e.preventDefault(); invite2(); }}>
          <TotpSetup otpauth={enroll!.otpauth} secret={enroll!.secret} bind:code />
          <button class="btn primary wide" type="submit" disabled={busy || code.replace(/\s/g, '').length !== 6}>{busy ? t('Creazione in corso…') : t('Conferma')}</button>
        </form>
      {:else}
        <div class="rec">
          <p>{t('Ecco il tuo codice di recupero. Serve se dimentichi la password: senza password e senza codice i dati non si possono recuperare. Viene mostrato una sola volta.')}</p>
          <code class="num">{shownRecovery}</code>
          <div class="btns"><button class="btn sm" onclick={copyRecovery}><Icon name="file" size={14} />{t('Copia')}</button><button class="btn sm" onclick={downloadRecovery}><Icon name="download" size={14} />{t('Scarica .txt')}</button></div>
          <label class="check"><input type="checkbox" bind:checked={savedRecovery} /><span>{t('Ho salvato il codice in un posto sicuro')}</span></label>
          <button class="btn primary wide" disabled={!savedRecovery || busy} onclick={invite3}>{t('Apri Marea')}</button>
        </div>
      {/if}

    {:else if screen === 'recover'}
      <form onsubmit={(e) => { e.preventDefault(); recover(); }}>
        <div class="field"><label for="ru">{t('Nome utente')}</label><input id="ru" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" bind:value={username} /></div>
        <div class="field"><label for="rr">{t('Codice di recupero')}</label><input id="rr" class="num" type="text" autocomplete="off" spellcheck="false" placeholder="XXXXX-XXXXX-XXXXX-…" bind:value={recovery} /></div>
        <div class="field"><label for="rc">{t('Codice dell’app di autenticazione')}</label><input id="rc" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="123456" bind:value={code} /></div>
        <div class="field"><label for="rn">{t('Nuova password')}</label><input id="rn" type="password" autocomplete="new-password" bind:value={pass} /></div>
        <div class="field"><label for="rn2">{t('Ripeti la password')}</label><input id="rn2" type="password" autocomplete="new-password" bind:value={pass2} /></div>
        <button class="btn primary wide" type="submit" disabled={busy || !username || recovery.length < 20 || code.replace(/\s/g, '').length !== 6 || !pass}>{busy ? t('Verifica in corso…') : t('Reimposta e accedi')}</button>
      </form>
      <p class="hint">{t('Hai perso anche l’app di autenticazione? Chiedi all’amministratore di azzerarla: riceverai un link per registrarne una nuova.')}</p>
      <button class="lnk" onclick={() => { screen = 'login'; error = ''; }}>{t('Torna all’accesso')}</button>
    {/if}

    {#if error}<p class="err" role="alert"><Icon name="alert" size={15} />{error}</p>{/if}
  </div>
</main>

<style>
  .access { min-height: 100vh; min-height: 100dvh; display: grid; place-items: center; padding: max(16px, env(safe-area-inset-top)) 16px max(16px, env(safe-area-inset-bottom)); background: radial-gradient(1200px 600px at 50% -10%, color-mix(in oklab, var(--accent) 10%, transparent), transparent), var(--bg); }
  .access.overlay { position: fixed; inset: 0; z-index: 90; background: color-mix(in oklab, var(--bg) 88%, transparent); backdrop-filter: blur(6px); overflow-y: auto; }
  .box { width: min(440px, 100%); background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-lg); padding: 26px; display: grid; gap: 16px; box-shadow: var(--shadow); animation: rise 0.4s var(--ease); }
  .brand { display: flex; gap: 14px; align-items: center; }
  .brand h1 { font-size: 22px; }
  .brand p { font-size: 13px; margin-top: 2px; }
  form { display: grid; gap: 12px; }
  .wide { width: 100%; justify-content: center; min-height: 44px; }
  .lnk { border: 0; background: none; color: var(--accent); font-size: 13px; text-align: center; cursor: pointer; padding: 6px; min-height: 32px; }
  .err { display: flex; gap: 8px; align-items: flex-start; color: var(--loss); font-size: 13px; background: color-mix(in oklab, var(--loss) 10%, transparent); border-radius: var(--r-sm); padding: 9px 11px; }
  .steps { list-style: none; display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; padding: 0; margin: 0; }
  .steps li { display: flex; gap: 7px; align-items: center; font-size: 12.5px; color: var(--text-3); font-weight: 560; }
  .steps span { width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; border: 1px solid var(--line-2); font-size: 11.5px; flex: none; }
  .steps li.on { color: var(--text); } .steps li.on span { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
  .steps li.done span { background: var(--accent-soft); border-color: var(--accent-soft); color: var(--accent-2); }
  .rec { display: grid; gap: 12px; font-size: 13.5px; }
  .rec code { display: block; padding: 12px; background: var(--surface-2); border: 1px solid var(--line); border-radius: var(--r-sm); font-size: 14px; letter-spacing: 0.03em; overflow-wrap: anywhere; text-align: center; }
  .btns { display: flex; gap: 8px; flex-wrap: wrap; }
  .check { display: flex; gap: 10px; align-items: center; font-size: 13.5px; }
  .bar { width: 140px; height: 3px; background: var(--surface-3); border-radius: 99px; overflow: hidden; justify-self: center; }
  .bar i { display: block; width: 40%; height: 100%; background: var(--accent); border-radius: 99px; animation: slide 1.1s ease-in-out infinite; }
  @keyframes slide { from { transform: translateX(-100%); } to { transform: translateX(260%); } }
  input { font-size: 16px; } /* niente zoom automatico su iPhone */
  @media (max-width: 420px) { .box { padding: 20px 16px; } }
</style>
