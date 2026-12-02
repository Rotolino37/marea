<script lang="ts">
  import { app } from '../stores/app.svelte';
  import { t, tk } from '../i18n/index.svelte';
  import { isTauri } from '../data/db';
  import Icon from '../ui/Icon.svelte';

  type Panel = null | 'create' | 'recovery' | 'password' | 'totp' | 'oidc' | 'remove';
  let panel = $state<Panel>(null);
  let busy = $state(false);
  let err = $state('');
  let hello = $state(false);
  const h = $derived(app.vault);
  const v = () => import('../data/vault');

  $effect(() => { if (app.settingsOpen && isTauri()) v().then((m) => m.helloAvailable()).then((x) => (hello = x)); });

  async function act(fn: () => Promise<void>) {
    busy = true; err = '';
    try { await fn(); } catch (e) { err = t((e as Error).message || String(e)); } finally { busy = false; }
  }
  const refresh = async () => { app.vault = (await v()).header(); };

  // creazione
  let user = $state('');
  let pass = $state('');
  let pass2 = $state('');
  let wipe = $state(true);
  let recovery = $state('');
  let saved = $state(false);
  const strong = $derived(pass.length >= 10);
  function open(p: Panel) { panel = panel === p ? null : p; err = ''; pass = ''; pass2 = ''; code = ''; }

  const create = () => act(async () => {
    if (!user.trim()) throw new Error(tk('Indica un nome utente.'));
    if (!strong) throw new Error(tk('La password deve avere almeno 10 caratteri.'));
    if (pass !== pass2) throw new Error(tk('Le due password non coincidono.'));
    await app.db?.persist?.();
    // porta nel file principale le scritture ancora nel registro WAL, poi chiude
    await app.db?.execute('PRAGMA wal_checkpoint(TRUNCATE)').catch(() => {});
    await app.db?.close?.();
    recovery = await (await v()).createVault(user, pass, wipe);
    pass = ''; pass2 = '';
    panel = 'recovery';
  });

  // password
  let oldPass = $state('');
  const changePass = () => act(async () => {
    if (!strong) throw new Error(tk('La password deve avere almeno 10 caratteri.'));
    if (pass !== pass2) throw new Error(tk('Le due password non coincidono.'));
    await (await v()).changePassword(oldPass, pass, user || undefined);
    oldPass = ''; pass = ''; pass2 = ''; panel = null; await refresh();
    app.toast(t('Password aggiornata.'), 'ok');
  });
  const regenRecovery = () => act(async () => { recovery = await (await v()).newRecovery(); saved = false; panel = 'recovery'; await refresh(); });

  // TOTP
  let secret = $state<Uint8Array | null>(null);
  let qr = $state('');
  let code = $state('');
  let secretText = $state('');
  async function startTotp() {
    open('totp');
    const c = await import('../core/vaultcrypto');
    secret = c.rand(20);
    secretText = c.base32(secret).match(/.{4}/g)!.join(' ');
    const QR = (await import('qrcode')).default;
    qr = await QR.toString(c.totpUri(secret, h!.user), { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0b1220', light: '#ffffff' } });
  }
  const confirmTotp = () => act(async () => { await (await v()).enableTotp(secret!, code); secret = null; panel = null; await refresh(); app.toast(t('Verifica in due passaggi attiva.'), 'ok'); });
  const offTotp = () => act(async () => { await (await v()).disableTotp(); await refresh(); });

  // Windows Hello
  const onHello = () => act(async () => { await (await v()).enableHello(t('Conferma per usare Windows Hello con Marea')); await refresh(); app.toast(t('Windows Hello attivo.'), 'ok'); });
  const offHello = () => act(async () => { await (await v()).disableHello(); await refresh(); });

  // OIDC
  let issuer = $state('');
  let clientId = $state('marea');
  let clientSecret = $state('');
  let port = $state(47823);
  let tested = $state<{ sub: string; label: string } | null>(null);
  const testOidc = () => act(async () => { tested = await (await v()).testOidc({ issuer: issuer.trim(), client_id: clientId.trim(), client_secret: clientSecret || undefined, port }); });
  const saveOidc = () => act(async () => {
    await (await v()).enableOidc({ issuer: issuer.trim().replace(/\/$/, ''), client_id: clientId.trim(), client_secret: clientSecret || undefined, port, sub: tested!.sub, label: tested!.label });
    tested = null; panel = null; await refresh(); app.toast(t('Accesso OIDC attivo.'), 'ok');
  });
  const offOidc = () => act(async () => { await (await v()).disableOidc(); await refresh(); });

  // rimozione della protezione
  const removeVault = () => act(async () => {
    const m = await v();
    await m.unlockPassword(h!, h!.user, pass, '').catch((e) => { if (e.code === 'totp') return null; throw e; });
    await m.disableVault(app.db!);
    location.reload();
  });

  async function copy(s: string) { try { await navigator.clipboard.writeText(s); app.toast(t('Copiato.'), 'ok'); } catch { /* */ } }
</script>

<section>
  <h3>{t('Sicurezza')}</h3>
  {#if !isTauri()}
    <p class="hint">{t('Disponibile nell\'app installata.')}</p>
  {:else if !h}
    <p class="hint">{t('Senza protezione il database è leggibile da chiunque abbia accesso al tuo utente di Windows. Con la protezione è cifrato (AES-256) e senza accesso non si vede alcun dato.')}</p>
    {#if panel !== 'create' && panel !== 'recovery'}
      <div class="btns"><button class="btn primary" onclick={() => open('create')}><Icon name="lock" size={15} />{t('Proteggi con password')}</button></div>
    {/if}
    {#if panel === 'create'}
      <div class="sub">
        <div class="grid2">
          <div class="field"><label for="su">{t('Nome utente')}</label><input id="su" type="text" autocomplete="username" bind:value={user} /></div>
          <div></div>
          <div class="field"><label for="sp">{t('Password')}</label><input id="sp" type="password" autocomplete="new-password" bind:value={pass} /><span class="hint">{t('Almeno 10 caratteri. Senza password né codice di recupero i dati non si possono recuperare.')}</span></div>
          <div class="field"><label for="sp2">{t('Ripeti la password')}</label><input id="sp2" type="password" autocomplete="new-password" bind:value={pass2} /></div>
        </div>
        <label class="check"><input type="checkbox" bind:checked={wipe} /><span><b>{t('Elimina anche le copie in chiaro nella cartella “backups”')}</b><span class="hint">{t('Sono le copie automatiche fatte prima degli aggiornamenti del database.')}</span></span></label>
        <div class="btns"><button class="btn primary" onclick={create} disabled={busy}>{busy ? t('Cifratura in corso…') : t('Cifra i dati')}</button><button class="btn" onclick={() => (panel = null)}>{t('Annulla')}</button></div>
      </div>
    {/if}
  {:else}
    <p class="hint">{t('Dati cifrati con AES-256. Utente: {u}.', { u: h.user })}</p>
    <div class="list">
      <div class="it"><div><b>{t('Password')}</b><span class="hint">{t('Sblocca l’archivio.')}</span></div><button class="btn sm" onclick={() => { user = h.user; open('password'); }}>{t('Cambia')}</button></div>
      {#if panel === 'password'}
        <div class="sub grid2">
          <div class="field"><label for="op">{t('Password attuale')}</label><input id="op" type="password" autocomplete="current-password" bind:value={oldPass} /></div>
          <div class="field"><label for="nu">{t('Nome utente')}</label><input id="nu" type="text" bind:value={user} /></div>
          <div class="field"><label for="np">{t('Nuova password')}</label><input id="np" type="password" autocomplete="new-password" bind:value={pass} /></div>
          <div class="field"><label for="np2">{t('Ripeti la password')}</label><input id="np2" type="password" autocomplete="new-password" bind:value={pass2} /></div>
          <div class="btns"><button class="btn primary" onclick={changePass} disabled={busy}>{t('Salva')}</button></div>
        </div>
      {/if}

      <div class="it"><div><b>{t('Codice di recupero')}</b><span class="hint">{t('Sblocca se perdi la password o l’app di autenticazione.')}</span></div><button class="btn sm" onclick={regenRecovery} disabled={busy}>{t('Genera nuovo')}</button></div>

      <div class="it"><div><b>{t('Verifica in due passaggi (TOTP)')}</b><span class="hint">{h.totp ? t('Attiva: oltre alla password serve il codice dell’app di autenticazione.') : t('Codice a 6 cifre da Google Authenticator, Aegis, 2FAS, Bitwarden…')}</span></div>
        {#if h.totp}<button class="btn sm" onclick={offTotp} disabled={busy}>{t('Disattiva')}</button>{:else}<button class="btn sm" onclick={startTotp}>{t('Attiva')}</button>{/if}</div>
      {#if panel === 'totp' && secret}
        <div class="sub totp">
          <div class="qr" aria-label={t('Codice QR per l’app di autenticazione')}>{@html qr}</div>
          <div class="grid1">
            <p class="hint">{t('Inquadra il codice con l’app di autenticazione, oppure inserisci a mano la chiave:')}</p>
            <code class="key">{secretText}</code>
            <div class="field"><label for="tc">{t('Codice mostrato dall’app')}</label><input id="tc" type="text" inputmode="numeric" maxlength="7" bind:value={code} placeholder="123456" /></div>
            <div class="btns"><button class="btn primary" onclick={confirmTotp} disabled={busy || code.length < 6}>{t('Conferma e attiva')}</button><button class="btn" onclick={() => (panel = null)}>{t('Annulla')}</button></div>
          </div>
        </div>
      {/if}

      <div class="it"><div><b>{t('Windows Hello e passkey')}</b><span class="hint">{h.hello ? t('Attivo: sblocchi con volto, impronta o PIN di Windows.') : hello ? t('Sblocca con volto, impronta, PIN o chiave di sicurezza configurati in Windows.') : t('Non disponibile su questo computer.')}</span></div>
        {#if h.hello}<button class="btn sm" onclick={offHello} disabled={busy}>{t('Disattiva')}</button>{:else}<button class="btn sm" onclick={onHello} disabled={busy || !hello}>{t('Attiva')}</button>{/if}</div>

      <div class="it"><div><b>{t('Accesso con OIDC')}</b><span class="hint">{h.oidc ? t('Attivo con {u} su {i}.', { u: h.oidc.label, i: h.oidc.issuer }) : t('Authelia, Authentik, Keycloak o un altro provider OpenID Connect.')}</span></div>
        {#if h.oidc}<button class="btn sm" onclick={offOidc} disabled={busy}>{t('Disattiva')}</button>{:else}<button class="btn sm" onclick={() => open('oidc')}>{t('Configura')}</button>{/if}</div>
      {#if panel === 'oidc'}
        <div class="sub">
          <div class="grid2">
            <div class="field"><label for="oi">{t('Indirizzo del provider (issuer)')}</label><input id="oi" type="text" placeholder="https://auth.example.com" bind:value={issuer} /></div>
            <div class="field"><label for="oc">{t('Client ID')}</label><input id="oc" type="text" bind:value={clientId} /></div>
            <div class="field"><label for="os">{t('Client secret (facoltativo)')}</label><input id="os" type="password" bind:value={clientSecret} /><span class="hint">{t('Meglio un client pubblico con PKCE: il secret resterebbe salvato in chiaro.')}</span></div>
            <div class="field"><label for="op2">{t('Porta locale')}</label><input id="op2" type="number" min="1024" max="65535" bind:value={port} /></div>
          </div>
          <p class="hint">{t('Nel provider registra come redirect URI:')} <code>http://127.0.0.1:{port}/callback</code> {t('e consenti PKCE (S256).')}</p>
          <pre class="code">{`# Authelia: identity_providers.oidc.clients
- client_id: '${clientId}'
  client_name: 'Marea'
  public: true
  authorization_policy: 'two_factor'
  require_pkce: true
  pkce_challenge_method: 'S256'
  redirect_uris: ['http://127.0.0.1:${port}/callback']
  scopes: ['openid', 'profile', 'email']
  token_endpoint_auth_method: 'none'`}</pre>
          {#if tested}<p class="ok"><Icon name="check" size={15} />{t('Accesso riuscito come {u}.', { u: tested.label })}</p>{/if}
          <div class="btns">
            <button class="btn" onclick={testOidc} disabled={busy || !issuer}>{busy ? t('In attesa del browser…') : t('Prova l’accesso')}</button>
            <button class="btn primary" onclick={saveOidc} disabled={busy || !tested}>{t('Salva')}</button>
          </div>
        </div>
      {/if}

      <div class="it"><div><b>{t('Blocco automatico')}</b><span class="hint">{t('Richiude l’archivio dopo un periodo senza attività.')}</span></div>
        <select value={app.settings.lock_after || '0'} onchange={(e) => app.saveSetting('lock_after', e.currentTarget.value)}>
          <option value="0">{t('Mai')}</option><option value="5">{t('5 minuti')}</option><option value="15">{t('15 minuti')}</option><option value="60">{t('1 ora')}</option>
        </select></div>

      <div class="it"><div><b>{t('Rimuovi la protezione')}</b><span class="hint">{t('Il database torna in chiaro.')}</span></div><button class="btn sm danger" onclick={() => open('remove')}>{t('Rimuovi')}</button></div>
      {#if panel === 'remove'}
        <div class="sub grid2">
          <div class="field"><label for="rp">{t('Conferma con la password')}</label><input id="rp" type="password" bind:value={pass} /></div>
          <div class="btns end"><button class="btn danger" onclick={removeVault} disabled={busy || !pass}>{t('Rimuovi la protezione')}</button></div>
        </div>
      {/if}
    </div>
    <p class="hint">{t('Windows Hello e OIDC sbloccano una copia della chiave protetta dal tuo utente di Windows: la password resta l’accesso più sicuro.')}</p>
  {/if}

  {#if panel === 'recovery' && recovery}
    <div class="sub rec">
      <b>{t('Codice di recupero')}</b>
      <p class="hint">{t('Conservalo fuori dal computer (password manager o su carta). Viene mostrato solo ora: senza password e senza questo codice i dati non si recuperano.')}</p>
      <code class="key big">{recovery}</code>
      <div class="btns"><button class="btn" onclick={() => copy(recovery)}><Icon name="file" size={15} />{t('Copia')}</button></div>
      <label class="check"><input type="checkbox" bind:checked={saved} /><span><b>{t('Ho salvato il codice in un posto sicuro')}</b></span></label>
      <div class="btns"><button class="btn primary" disabled={!saved} onclick={() => { if (!h) location.reload(); else { recovery = ''; panel = null; } }}>{!h ? t('Riavvia e accedi') : t('Fatto')}</button></div>
    </div>
  {/if}
  {#if err}<p class="err" role="alert"><Icon name="alert" size={15} />{err}</p>{/if}
</section>

<style>
  section { display: grid; gap: 10px; padding-bottom: 16px; border-bottom: 1px solid var(--line); }
  h3 { font-size: 13px; color: var(--text-2); }
  .btns { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
  .btns.end { align-self: end; }
  .list { display: grid; }
  .it { display: flex; justify-content: space-between; align-items: center; gap: 16px; padding: 10px 0; border-top: 1px solid var(--line); }
  .it > div { display: grid; gap: 2px; min-width: 0; }
  .it b { font-weight: 580; font-size: 13.5px; }
  .it select { min-width: 130px; }
  .sub { display: grid; gap: 12px; padding: 14px; margin: 2px 0 8px; background: var(--surface-2); border: 1px solid var(--line); border-radius: var(--r); }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; align-items: start; }
  .grid1 { display: grid; gap: 10px; align-content: start; }
  .totp { grid-template-columns: 168px 1fr; align-items: start; }
  .qr { width: 168px; height: 168px; background: #fff; border-radius: 10px; padding: 6px; }
  .qr :global(svg) { width: 100%; height: 100%; display: block; }
  .key { font: 600 13px/1.5 ui-monospace, Consolas, monospace; letter-spacing: 0.04em; background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-sm); padding: 8px 10px; word-break: break-all; }
  .key.big { font-size: 15px; text-align: center; }
  .code { margin: 0; padding: 10px 12px; background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-sm); font: 12px/1.5 ui-monospace, Consolas, monospace; overflow-x: auto; }
  .check { display: flex; gap: 10px; align-items: flex-start; }
  .check input { margin-top: 3px; width: 16px; height: 16px; accent-color: var(--accent); }
  .check span { display: grid; gap: 2px; }
  .check b { font-weight: 580; }
  .ok { display: flex; gap: 6px; align-items: center; color: var(--gain); font-size: 13px; }
  .err { display: flex; gap: 8px; align-items: flex-start; color: var(--loss); font-size: 13px; }
  code { font-family: ui-monospace, Consolas, monospace; font-size: 12px; }
</style>
