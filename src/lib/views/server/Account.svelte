<script lang="ts">
  // Account sul server: password, codice di recupero, app di autenticazione, sessioni, copia dei dati.
  import { app } from '../../stores/app.svelte';
  import { access, type Enroll } from '../../stores/access.svelte';
  import { passwordProblem } from '../../core/accountcrypto';
  import { t, tk } from '../../i18n/index.svelte';
  import Icon from '../../ui/Icon.svelte';
  import TotpSetup from '../../ui/TotpSetup.svelte';

  type Panel = null | 'password' | 'recovery' | 'totp' | 'shown';
  let panel = $state<Panel>(null);
  let busy = $state(false);
  let err = $state('');
  let oldPass = $state('');
  let pass = $state('');
  let pass2 = $state('');
  let code = $state('');
  let newCode = $state('');
  let enroll = $state<Enroll | null>(null);
  let recovery = $state('');
  let saved = $state(false);
  let fileEl = $state<HTMLInputElement | null>(null);
  const user = $derived(access.status?.session?.username || '');
  const isUser = $derived(access.status?.session?.role === 'user');

  function open(p: Panel) { panel = panel === p ? null : p; err = ''; oldPass = ''; pass = ''; pass2 = ''; code = ''; newCode = ''; enroll = null; }
  async function act(fn: () => Promise<void>) {
    busy = true; err = '';
    try { await fn(); } catch (e) { err = t((e as Error).message || String(e)); } finally { busy = false; }
  }

  const changePass = () => act(async () => {
    const p = passwordProblem(pass, user); if (p) throw new Error(tk(p));
    if (pass !== pass2) throw new Error(tk('Le due password non coincidono.'));
    await access.changePassword(oldPass, code.replace(/\s/g, ''), pass);
    open(null); app.toast(t('Password aggiornata. Le altre sessioni sono state chiuse.'), 'ok');
  });
  const regenRecovery = () => act(async () => {
    recovery = await access.newRecovery(oldPass, code.replace(/\s/g, ''));
    saved = false; oldPass = ''; code = ''; panel = 'shown';
  });
  const totpStart = () => act(async () => { enroll = await access.totpStart(oldPass, code.replace(/\s/g, '')); oldPass = ''; code = ''; });
  const totpFinish = () => act(async () => { await access.totpFinish(enroll!.ticket, newCode); open(null); app.toast(t('Nuova app di autenticazione attiva.'), 'ok'); });
  const logoutAll = () => act(async () => { await app.db?.persist?.(); await access.logoutAll(); location.reload(); });
  const logout = () => act(async () => { await app.logout(); });

  // copia in chiaro: resta sul dispositivo dell'utente
  function exportDb() {
    const db = app.db as unknown as { exportBytes?: () => Uint8Array };
    if (!db?.exportBytes) return;
    const blob = new Blob([db.exportBytes() as BlobPart], { type: 'application/x-sqlite3' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `marea-${user}-${new Date().toISOString().slice(0, 10)}.db`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function importDb(f: File | undefined) {
    if (!f) return;
    if (!confirm(t('Sostituire tutti i dati di questo account con il file {f}? L’operazione non si annulla: salva prima una copia.', { f: f.name }))) return;
    await act(async () => {
      await app.db?.persist?.();
      const { replaceServerDb } = await import('../../data/server-vault');
      await replaceServerDb(new Uint8Array(await f.arrayBuffer()));
      app.toast(t('Dati caricati. Riapro Marea…'), 'ok');
      setTimeout(() => location.reload(), 900);
    });
  }
  async function copy() { try { await navigator.clipboard.writeText(recovery); app.toast(t('Codice copiato.'), 'ok'); } catch { /* */ } }
</script>

<section>
  <h3>{t('Account')}</h3>
  <p class="hint">{isUser ? t('Accesso come {u} su {h}. I dati sono cifrati nel browser con la tua password: il server conserva solo dati illeggibili.', { u: user, h: location.host }) : t('Accesso come {u} su {h}.', { u: user, h: location.host })}</p>
  <div class="list">
    <div class="it"><div><b>{t('Password')}</b><span class="hint">{t('Cambiandola chiudi le altre sessioni.')}</span></div><button class="btn sm" onclick={() => open('password')}>{t('Cambia')}</button></div>
    {#if panel === 'password'}
      <div class="sub">
        <input type="text" autocomplete="username" value={user} hidden readonly />
        <div class="grid2">
          <div class="field"><label for="ao">{t('Password attuale')}</label><input id="ao" type="password" autocomplete="current-password" bind:value={oldPass} /></div>
          <div class="field"><label for="ac">{t('Codice dell’app di autenticazione')}</label><input id="ac" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="7" bind:value={code} /></div>
          <div class="field"><label for="an">{t('Nuova password')}</label><input id="an" type="password" autocomplete="new-password" bind:value={pass} /></div>
          <div class="field"><label for="an2">{t('Ripeti la password')}</label><input id="an2" type="password" autocomplete="new-password" bind:value={pass2} /></div>
        </div>
        <div class="btns"><button class="btn primary" onclick={changePass} disabled={busy || !oldPass || !pass || code.replace(/\s/g, '').length !== 6}>{busy ? t('Verifica in corso…') : t('Salva')}</button></div>
      </div>
    {/if}
    {#if isUser}
      <div class="it"><div><b>{t('Codice di recupero')}</b><span class="hint">{t('Ne crea uno nuovo: quello vecchio smette di funzionare.')}</span></div><button class="btn sm" onclick={() => open('recovery')}>{t('Rigenera')}</button></div>
      {#if panel === 'recovery'}
        <div class="sub"><div class="grid2">
          <input type="text" autocomplete="username" value={user} hidden readonly />
          <div class="field"><label for="ro">{t('Password')}</label><input id="ro" type="password" autocomplete="current-password" bind:value={oldPass} /></div>
          <div class="field"><label for="rc">{t('Codice dell’app di autenticazione')}</label><input id="rc" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="7" bind:value={code} /></div>
        </div><div class="btns"><button class="btn primary" onclick={regenRecovery} disabled={busy || !oldPass || code.replace(/\s/g, '').length !== 6}>{t('Crea il nuovo codice')}</button></div></div>
      {/if}
      {#if panel === 'shown'}
        <div class="sub">
          <p class="hint">{t('Nuovo codice di recupero. Viene mostrato una sola volta.')}</p>
          <code class="key">{recovery}</code>
          <div class="btns"><button class="btn sm" onclick={copy}><Icon name="file" size={14} />{t('Copia')}</button></div>
          <label class="check"><input type="checkbox" bind:checked={saved} /><span>{t('Ho salvato il codice in un posto sicuro')}</span></label>
          <div class="btns"><button class="btn primary" disabled={!saved} onclick={() => { recovery = ''; panel = null; }}>{t('Fatto')}</button></div>
        </div>
      {/if}
    {/if}
    <div class="it"><div><b>{t('App di autenticazione')}</b><span class="hint">{t('Per passare a un nuovo telefono.')}</span></div><button class="btn sm" onclick={() => open('totp')}>{t('Cambia')}</button></div>
    {#if panel === 'totp'}
      <div class="sub">
        {#if !enroll}
          <div class="grid2">
            <input type="text" autocomplete="username" value={user} hidden readonly />
            <div class="field"><label for="to">{t('Password')}</label><input id="to" type="password" autocomplete="current-password" bind:value={oldPass} /></div>
            <div class="field"><label for="tc0">{t('Codice attuale')}</label><input id="tc0" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="7" bind:value={code} /></div>
          </div>
          <div class="btns"><button class="btn primary" onclick={totpStart} disabled={busy || !oldPass || code.replace(/\s/g, '').length !== 6}>{t('Continua')}</button></div>
        {:else}
          <TotpSetup otpauth={enroll.otpauth} secret={enroll.secret} bind:code={newCode} />
          <div class="btns"><button class="btn primary" onclick={totpFinish} disabled={busy || newCode.replace(/\s/g, '').length !== 6}>{t('Conferma e attiva')}</button></div>
        {/if}
      </div>
    {/if}
    <div class="it"><div><b>{t('Sessioni')}</b><span class="hint">{t('Chiude l’accesso su tutti i dispositivi, compreso questo.')}</span></div><button class="btn sm" onclick={logoutAll} disabled={busy}>{t('Esci ovunque')}</button></div>
    {#if isUser}
      <div class="it"><div><b>{t('Copia dei dati')}</b><span class="hint">{t('Scarica il database in chiaro (si apre con l’app desktop) o carica un database salvato dall’app desktop.')}</span></div>
        <div class="btns"><button class="btn sm" onclick={exportDb}><Icon name="download" size={14} />{t('Scarica')}</button><button class="btn sm" onclick={() => fileEl?.click()} disabled={busy}><Icon name="upload" size={14} />{t('Carica')}</button></div></div>
      <input type="file" accept=".db,application/x-sqlite3,application/octet-stream" hidden bind:this={fileEl} onchange={(e) => { importDb(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
    {/if}
  </div>
  {#if err}<p class="err" role="alert"><Icon name="alert" size={15} />{err}</p>{/if}
  <div class="btns"><button class="btn" onclick={logout}><Icon name="lock" size={15} />{t('Esci')}</button></div>
</section>

<style>
  section { display: grid; gap: 10px; padding-bottom: 16px; border-bottom: 1px solid var(--line); }
  h3 { font-size: 13px; color: var(--text-2); }
  .btns { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
  .list { display: grid; }
  .it { display: flex; justify-content: space-between; align-items: center; gap: 16px; padding: 10px 0; border-top: 1px solid var(--line); }
  .it > div:first-child { display: grid; gap: 2px; min-width: 0; }
  .it b { font-weight: 580; font-size: 13.5px; }
  .sub { display: grid; gap: 12px; padding: 14px; margin: 2px 0 8px; background: var(--surface-2); border: 1px solid var(--line); border-radius: var(--r); }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; align-items: start; }
  .key { font: 600 14px/1.5 ui-monospace, Consolas, monospace; letter-spacing: 0.04em; background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-sm); padding: 10px; overflow-wrap: anywhere; text-align: center; }
  .check { display: flex; gap: 10px; align-items: center; font-size: 13.5px; }
  .err { display: flex; gap: 8px; align-items: flex-start; color: var(--loss); font-size: 13px; }
  @media (max-width: 560px) { .grid2 { grid-template-columns: 1fr; } .it { flex-wrap: wrap; } }
</style>
