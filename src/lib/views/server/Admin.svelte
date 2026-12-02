<script lang="ts">
  // Console dell'amministratore: utenti, inviti, impostazioni globali, registro degli eventi, stato del server.
  // L'amministratore non ha un portafoglio e non può leggere quelli degli utenti.
  import { onMount } from 'svelte';
  import { app, APP_REPO } from '../../stores/app.svelte';
  import { access } from '../../stores/access.svelte';
  import { api } from '../../platform';
  import { compareVersions, isPrerelease, newerVersion } from '../../core/version';
  import { i18n, LANGS, t, tk, type Lang } from '../../i18n/index.svelte';
  import Logo from '../../ui/Logo.svelte';
  import Icon from '../../ui/Icon.svelte';
  import Account from './Account.svelte';

  interface U { id: string; username: string; role: 'admin' | 'user'; created: string; status: 'active' | 'disabled'; lastLogin: string | null; locked: boolean; size: number; version: number }
  interface Inv { id: string; kind: 'invite' | 'reenroll'; username: string; created: string; expires: number }
  interface S { sessionIdleMin: number; sessionMaxHours: number; allowCustomFeeds: boolean; backupKeep: number }
  interface Ev { t: string; type: string; user?: string; ip?: string; detail?: string }
  interface Info { version: string; dataDir: string; tls: string; publicUrl: string | null; trustProxy: boolean; lastBackup: string | null; backups: { name: string; size: number }[]; sessions: number }

  let tab = $state<'users' | 'settings' | 'audit' | 'server'>('users');
  let users = $state<U[]>([]);
  let invites = $state<Inv[]>([]);
  let settings = $state<S | null>(null);
  let audit = $state<Ev[]>([]);
  let info = $state<Info | null>(null);
  let err = $state('');
  let busy = $state(false);

  let newUser = $state('');
  let link = $state<{ url: string; expires: number; who: string; kind: string } | null>(null);
  let qr = $state('');
  let confirmFor = $state<{ u: U; action: 'reset-totp' | 'delete' } | null>(null);
  let stepCode = $state('');
  let typed = $state('');
  let update = $state<string | null>(null);

  async function load() {
    try {
      const d = await api<{ users: U[]; invites: Inv[]; settings: S; audit: Ev[]; info: Info }>('/api/admin/overview');
      users = d.users; invites = d.invites; settings = d.settings; audit = d.audit; info = d.info;
    } catch (e) { err = t((e as Error).message); if ((e as { status?: number }).status === 401) location.reload(); }
  }
  onMount(() => { load(); checkUpdate(); const i = setInterval(load, 30_000); return () => clearInterval(i); });

  async function act(fn: () => Promise<void>) {
    busy = true; err = '';
    try { await fn(); await load(); } catch (e) { err = t((e as Error).message || String(e)); } finally { busy = false; }
  }
  async function showLink(url: string, expires: number, who: string, kind: string) {
    link = { url, expires, who, kind };
    const QR = (await import('qrcode')).default;
    qr = await QR.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0b1220', light: '#ffffff' } });
  }
  const invite = () => act(async () => {
    const who = newUser.trim().toLowerCase();
    const r = await api<{ url: string; expires: number }>('/api/admin/invites', { body: { username: who } });
    newUser = '';
    await showLink(r.url, r.expires, who, 'invite');
  });
  const revoke = (i: Inv) => act(async () => { await api(`/api/admin/invites/${i.id}`, { method: 'DELETE' }); });
  const simple = (u: U, a: 'disable' | 'enable' | 'logout' | 'unlock') => act(async () => { await api(`/api/admin/users/${u.id}/${a}`, { body: {} }); app.toast(t('Fatto.'), 'ok'); });
  const confirmAction = () => act(async () => {
    const c = confirmFor!;
    const r = await api<{ url?: string; expires?: number }>(`/api/admin/users/${c.u.id}/${c.action}`, { body: { code: stepCode.replace(/\s/g, '') } });
    confirmFor = null; stepCode = ''; typed = '';
    if (r.url) await showLink(r.url, r.expires!, c.u.username, 'reenroll');
    else app.toast(t('Utente eliminato.'), 'ok');
  });
  const saveSettings = () => act(async () => { settings = await api<S>('/api/admin/settings', { method: 'PUT', body: settings }); app.toast(t('Impostazioni salvate.'), 'ok'); });
  const backup = () => act(async () => { const r = await api<{ name: string }>('/api/admin/backup', { body: {} }); app.toast(t('Copia {n} creata.', { n: r.name }), 'ok'); });

  async function checkUpdate() {
    try {
      const tags = await (await fetch(`/api/proxy?url=${encodeURIComponent(`https://api.github.com/repos/${APP_REPO}/tags?per_page=30`)}`, { credentials: 'same-origin' })).json() as { name: string }[];
      const cur = info?.version || access.status?.version || app.version;
      const beta = isPrerelease(cur);
      const best = tags.map((x) => x.name.replace(/^v/, '')).filter((v) => /^\d/.test(v) && newerVersion(v, cur) && (beta || !isPrerelease(v))).sort((a, b) => compareVersions(b, a))[0];
      update = best || null;
    } catch { update = null; }
  }

  async function copy(s: string) { try { await navigator.clipboard.writeText(s); app.toast(t('Copiato.'), 'ok'); } catch { /* */ } }
  const when = (s: string | null) => (s ? new Date(s).toLocaleString(i18n.locale) : '—');
  const mb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} kB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
  const EV: Record<string, string> = {
    'setup.done': tk('Configurazione iniziale'), 'setup.fail': tk('Codice di configurazione errato'), login: tk('Accesso'), 'login.fail': tk('Accesso non riuscito'),
    'login.locked': tk('Accesso bloccato'), 'unlock.fail.logout': tk('Troppi sblocchi errati'), recover: tk('Password reimpostata con il codice di recupero'),
    'recover.fail': tk('Recupero non riuscito'), 'user.created': tk('Utente creato'), 'invite.created': tk('Invito creato'), 'password.changed': tk('Password cambiata'),
    'recovery.changed': tk('Codice di recupero rigenerato'), 'totp.changed': tk('App di autenticazione cambiata'), 'totp.reenrolled': tk('App di autenticazione registrata di nuovo'),
    'account.fail': tk('Verifica non riuscita'), 'admin.disable': tk('Utente disattivato'), 'admin.enable': tk('Utente riattivato'), 'admin.logout': tk('Sessioni chiuse'),
    'admin.unlock': tk('Utente sbloccato'), 'admin.reset-totp': tk('App di autenticazione azzerata'), 'admin.delete': tk('Utente eliminato'),
    'admin.settings': tk('Impostazioni modificate'), 'admin.backup': tk('Copia manuale'), 'admin.reset': tk('Amministratore reimpostato da riga di comando'),
  };
  const bad = (ty: string) => /fail|locked|delete|reset/.test(ty);

  let theme = $state(document.documentElement.dataset.theme || 'light');
  function toggleTheme() { theme = theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = theme; try { localStorage.setItem('marea-theme', theme); } catch { /* */ } }
</script>

<div class="admin">
  <header>
    <div class="brand"><Logo size={28} /><div><b>Marea</b><span>{t('Amministrazione')}</span></div></div>
    <div class="tools">
      <select aria-label={t('Lingua')} value={i18n.lang} onchange={(e) => i18n.set(e.currentTarget.value as Lang)}>{#each LANGS as l}<option value={l.id}>{l.name}</option>{/each}</select>
      <button class="icon-btn" onclick={toggleTheme} aria-label={t('Cambia tema')} title={t('Cambia tema')}><Icon name={theme === 'dark' ? 'sun' : 'moon'} /></button>
      <button class="btn sm" onclick={() => app.logout()}><Icon name="lock" size={14} />{t('Esci')}</button>
    </div>
  </header>

  <nav class="seg tabs" aria-label={t('Sezioni')}>
    {#each [['users', tk('Utenti')], ['settings', tk('Impostazioni')], ['audit', tk('Registro')], ['server', tk('Server')]] as [k, l]}
      <button aria-pressed={tab === k} onclick={() => (tab = k as typeof tab)}>{t(l)}</button>
    {/each}
  </nav>

  {#if update}
    <div class="note"><Icon name="download" size={16} /><span>{t('È disponibile Marea {v}. Con Docker: docker compose pull && docker compose up -d. Su Proxmox: pct exec <ID> -- marea-update.', { v: update })}</span></div>
  {/if}
  {#if err}<p class="err" role="alert"><Icon name="alert" size={15} />{err}</p>{/if}

  {#if tab === 'users'}
    <div class="cols">
      <section class="card">
        <div class="card-h"><h2>{t('Invita un utente')}</h2></div>
        <div class="card-b grid">
          <p class="hint">{t('Ogni persona ha il suo portafoglio, cifrato con la sua password. Crea un link di invito e aprilo sul dispositivo dell’utente: sceglierà la password e registrerà l’app di autenticazione.')}</p>
          <form class="row" onsubmit={(e) => { e.preventDefault(); invite(); }}>
            <input type="text" autocapitalize="none" spellcheck="false" placeholder={t('Nome utente (es. marco)')} aria-label={t('Nome utente')} bind:value={newUser} />
            <button class="btn primary" type="submit" disabled={busy || newUser.trim().length < 3}><Icon name="plus" size={15} />{t('Crea invito')}</button>
          </form>
          {#if link}
            <div class="link">
              <div class="qr" aria-label={t('Codice QR del link')}>{@html qr}</div>
              <div class="lk">
                <b>{link.kind === 'invite' ? t('Invito per {u}', { u: link.who }) : t('Nuova registrazione dell’app per {u}', { u: link.who })}</b>
                <code class="num">{link.url}</code>
                <span class="hint">{t('Valido fino al {d}, una sola volta. Invialo solo all’interessato: chi lo apre per primo crea l’accesso.', { d: new Date(link.expires).toLocaleString(i18n.locale) })}</span>
                <div class="row2"><button class="btn sm" onclick={() => copy(link!.url)}><Icon name="file" size={14} />{t('Copia link')}</button><button class="btn sm ghost" onclick={() => (link = null)}>{t('Chiudi')}</button></div>
              </div>
            </div>
          {/if}
          {#if invites.length}
            <div class="pend">
              <span class="label">{t('Link in attesa')}</span>
              {#each invites as i (i.id)}
                <div class="it"><span><b>{i.username}</b> · {i.kind === 'invite' ? t('invito') : t('nuova app di autenticazione')} · {t('scade il {d}', { d: new Date(i.expires).toLocaleDateString(i18n.locale) })}</span><button class="btn sm ghost danger" onclick={() => revoke(i)}>{t('Revoca')}</button></div>
              {/each}
            </div>
          {/if}
        </div>
      </section>

      <section class="card">
        <div class="card-h"><h2>{t('Utenti')}</h2><span class="hint">{t('{n} account', { n: users.length })}</span></div>
        <div class="card-b users">
          {#each users as u (u.id)}
            <div class="user">
              <div class="who">
                <b>{u.username}</b>
                <span class="tags">
                  <span class="tag" class:acc={u.role === 'admin'}>{u.role === 'admin' ? t('amministratore') : t('utente')}</span>
                  {#if u.status === 'disabled'}<span class="tag bad">{t('disattivato')}</span>{/if}
                  {#if u.locked}<span class="tag bad">{t('bloccato')}</span>{/if}
                </span>
                <span class="hint">{t('Ultimo accesso: {d}', { d: when(u.lastLogin) })}{#if u.role === 'user'} · {mb(u.size)}{/if}</span>
              </div>
              {#if u.role === 'user'}
                <div class="acts">
                  {#if u.locked}<button class="btn sm" onclick={() => simple(u, 'unlock')} disabled={busy}>{t('Sblocca')}</button>{/if}
                  <button class="btn sm" onclick={() => simple(u, u.status === 'active' ? 'disable' : 'enable')} disabled={busy}>{u.status === 'active' ? t('Disattiva') : t('Riattiva')}</button>
                  <button class="btn sm" onclick={() => simple(u, 'logout')} disabled={busy}>{t('Disconnetti')}</button>
                  <button class="btn sm" onclick={() => { confirmFor = { u, action: 'reset-totp' }; stepCode = ''; }} disabled={busy}>{t('Azzera 2FA')}</button>
                  <button class="btn sm danger" onclick={() => { confirmFor = { u, action: 'delete' }; stepCode = ''; typed = ''; }} disabled={busy}>{t('Elimina')}</button>
                </div>
              {/if}
              {#if confirmFor?.u.id === u.id}
                <form class="confirm" onsubmit={(e) => { e.preventDefault(); confirmAction(); }}>
                  <p>{confirmFor.action === 'delete'
                    ? t('Elimina {u} e il suo portafoglio dal server. Non si annulla: le copie giornaliere vengono sovrascritte entro {n} giorni.', { u: u.username, n: settings?.backupKeep ?? 14 })
                    : t('Chiude le sessioni di {u} e crea un link per registrare una nuova app di autenticazione. Servirà comunque la sua password.', { u: u.username })}</p>
                  {#if confirmFor.action === 'delete'}<div class="field"><label for="ty">{t('Scrivi {u} per confermare', { u: u.username })}</label><input id="ty" type="text" autocapitalize="none" bind:value={typed} /></div>{/if}
                  <div class="field"><label for="sc">{t('Il tuo codice di verifica')}</label><input id="sc" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="123456" bind:value={stepCode} /></div>
                  <div class="row2">
                    <button class="btn primary" class:dangerbg={confirmFor.action === 'delete'} type="submit" disabled={busy || stepCode.replace(/\s/g, '').length !== 6 || (confirmFor.action === 'delete' && typed.trim().toLowerCase() !== u.username)}>{confirmFor.action === 'delete' ? t('Elimina definitivamente') : t('Azzera e crea il link')}</button>
                    <button class="btn" type="button" onclick={() => (confirmFor = null)}>{t('Annulla')}</button>
                  </div>
                </form>
              {/if}
            </div>
          {/each}
        </div>
      </section>
    </div>

  {:else if tab === 'settings' && settings}
    <section class="card narrow">
      <div class="card-h"><h2>{t('Impostazioni globali')}</h2></div>
      <form class="card-b grid" onsubmit={(e) => { e.preventDefault(); saveSettings(); }}>
        <div class="g2">
          <div class="field"><label for="si">{t('Blocco per inattività (minuti)')}</label><input id="si" type="number" min="5" max="720" bind:value={settings.sessionIdleMin} /><span class="hint">{t('Dopo questo tempo senza attività serve di nuovo la password.')}</span></div>
          <div class="field"><label for="sm">{t('Durata massima della sessione (ore)')}</label><input id="sm" type="number" min="1" max="720" bind:value={settings.sessionMaxHours} /><span class="hint">{t('Poi servono di nuovo password e codice di verifica.')}</span></div>
          <div class="field"><label for="bk">{t('Copie giornaliere da tenere')}</label><input id="bk" type="number" min="1" max="365" bind:value={settings.backupKeep} /><span class="hint">{t('Copie cifrate di tutto il server, nella cartella backups.')}</span></div>
        </div>
        <label class="check"><input type="checkbox" bind:checked={settings.allowCustomFeeds} /><span><b>{t('Permetti fonti di notizie personalizzate')}</b><span class="hint">{t('Il server scarica i feed indicati dagli utenti. Gli indirizzi della rete locale restano sempre bloccati.')}</span></span></label>
        <div class="row2"><button class="btn primary" type="submit" disabled={busy}>{t('Salva')}</button></div>
      </form>
    </section>

  {:else if tab === 'audit'}
    <section class="card">
      <div class="card-h"><h2>{t('Registro degli eventi')}</h2><span class="hint">{t('Ultimi {n} eventi', { n: audit.length })}</span></div>
      <div class="card-b">
        <ul class="log">
          {#each audit as e}
            <li class:bad={bad(e.type)}>
              <span class="num tm">{new Date(e.t).toLocaleString(i18n.locale)}</span>
              <span class="ev">{t(EV[e.type] || e.type)}{#if e.detail} · <span class="muted">{e.detail}</span>{/if}</span>
              <span class="muted wh">{e.user || '—'}{#if e.ip} · {e.ip}{/if}</span>
            </li>
          {/each}
        </ul>
      </div>
    </section>

  {:else if tab === 'server' && info}
    <div class="cols">
      <section class="card">
        <div class="card-h"><h2>{t('Server')}</h2></div>
        <div class="card-b">
          <dl class="kv">
            <dt>{t('Versione')}</dt><dd class="num">{info.version}</dd>
            <dt>{t('Cartella dati')}</dt><dd class="num">{info.dataDir}</dd>
            <dt>{t('HTTPS')}</dt><dd>{info.tls === 'auto' ? t('certificato autofirmato') : info.tls === 'files' ? t('certificato indicato') : t('fornito dal proxy')}</dd>
            <dt>{t('Indirizzo pubblico')}</dt><dd class="num">{info.publicUrl || location.origin}</dd>
            <dt>{t('Sessioni attive')}</dt><dd class="num">{info.sessions}</dd>
            <dt>{t('Ultima copia')}</dt><dd>{when(info.lastBackup)}</dd>
          </dl>
          <div class="row2"><button class="btn" onclick={backup} disabled={busy}><Icon name="download" size={15} />{t('Copia ora')}</button><button class="btn ghost" onclick={checkUpdate}><Icon name="refresh" size={15} />{t('Controlla aggiornamenti')}</button></div>
          {#if info.backups.length}
            <ul class="bks">{#each info.backups.slice(0, 8) as b}<li><span class="num">{b.name}</span><span class="muted num">{mb(b.size)}</span></li>{/each}</ul>
          {/if}
        </div>
      </section>
      <section class="card"><div class="card-b"><Account /></div></section>
    </div>
  {/if}
</div>

<style>
  .admin { max-width: 1280px; margin: 0 auto; padding: max(16px, env(safe-area-inset-top)) 20px max(40px, env(safe-area-inset-bottom)); display: grid; gap: 16px; }
  header { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
  .brand { display: flex; align-items: center; gap: 10px; }
  .brand div { display: grid; line-height: 1.2; } .brand b { font-size: 17px; } .brand span { font-size: 12.5px; color: var(--text-3); }
  .tools { display: flex; gap: 8px; align-items: center; }
  .tools select { min-height: 32px; }
  .tabs { justify-self: start; }
  .note { display: flex; gap: 10px; align-items: flex-start; padding: 12px 14px; border-radius: var(--r); border: 1px solid var(--accent); background: var(--accent-soft); color: var(--accent-2); font-size: 13px; }
  .err { display: flex; gap: 8px; align-items: flex-start; color: var(--loss); font-size: 13px; }
  .cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr); gap: 16px; align-items: start; }
  h2 { font-size: 15px; }
  .grid { display: grid; gap: 14px; }
  .row { display: flex; gap: 8px; } .row input { flex: 1; min-width: 0; }
  .row2 { display: flex; gap: 8px; flex-wrap: wrap; }
  .link { display: grid; grid-template-columns: 132px minmax(0, 1fr); gap: 14px; padding: 14px; border-radius: var(--r); background: var(--surface-2); border: 1px solid var(--line); }
  .qr { width: 132px; height: 132px; background: #fff; border-radius: var(--r-sm); padding: 5px; }
  .qr :global(svg) { width: 100%; height: 100%; display: block; }
  .lk { display: grid; gap: 8px; min-width: 0; align-content: start; }
  .lk code { font-size: 12px; overflow-wrap: anywhere; background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-sm); padding: 8px; }
  .pend { display: grid; gap: 2px; }
  .it { display: flex; justify-content: space-between; align-items: center; gap: 10px; font-size: 13px; padding: 6px 0; border-top: 1px solid var(--line); }
  .users { display: grid; gap: 0; padding-top: 6px; }
  .user { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 10px 14px; padding: 12px 0; border-top: 1px solid var(--line); align-items: center; }
  .user:first-child { border-top: 0; }
  .who { display: grid; gap: 3px; min-width: 0; }
  .who b { font-size: 14px; }
  .tags { display: flex; gap: 6px; flex-wrap: wrap; }
  .tag { font-size: 11.5px; font-weight: 600; padding: 1px 8px; border-radius: 99px; background: var(--surface-2); border: 1px solid var(--line); color: var(--text-2); }
  .tag.acc { color: var(--accent-2); background: var(--accent-soft); border-color: transparent; }
  .tag.bad { color: var(--loss); background: color-mix(in oklab, var(--loss) 10%, transparent); border-color: transparent; }
  .acts { display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
  .confirm { grid-column: 1 / -1; display: grid; gap: 10px; padding: 14px; border-radius: var(--r); background: var(--surface-2); border: 1px solid var(--line); font-size: 13px; }
  .dangerbg { background: var(--loss); border-color: var(--loss); }
  .narrow { max-width: 760px; }
  .g2 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
  .check { display: flex; gap: 10px; align-items: flex-start; }
  .check input { margin-top: 3px; width: 16px; height: 16px; accent-color: var(--accent); }
  .check span { display: grid; gap: 2px; } .check b { font-weight: 580; font-size: 13.5px; }
  .log { list-style: none; margin: 0; padding: 0; display: grid; }
  .log li { display: grid; grid-template-columns: 170px minmax(0, 1fr) minmax(0, 220px); gap: 12px; padding: 8px 0; border-top: 1px solid var(--line); font-size: 13px; }
  .log li:first-child { border-top: 0; }
  .log li.bad .ev { color: var(--loss); }
  .tm { color: var(--text-3); font-size: 12px; }
  .wh { text-align: right; overflow-wrap: anywhere; font-size: 12px; }
  .kv { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 8px 16px; margin: 0 0 14px; font-size: 13px; }
  .kv dt { color: var(--text-3); } .kv dd { margin: 0; overflow-wrap: anywhere; }
  .bks { list-style: none; margin: 14px 0 0; padding: 0; display: grid; font-size: 12.5px; }
  .bks li { display: flex; justify-content: space-between; padding: 5px 0; border-top: 1px solid var(--line); }
  @media (max-width: 980px) { .cols { grid-template-columns: 1fr; } }
  @media (max-width: 640px) {
    .admin { padding-left: 12px; padding-right: 12px; }
    .g2 { grid-template-columns: 1fr; }
    .user { grid-template-columns: 1fr; }
    .acts { justify-content: flex-start; }
    .link { grid-template-columns: 1fr; justify-items: center; }
    .log li { grid-template-columns: 1fr; gap: 2px; }
    .wh { text-align: left; }
    .row { flex-direction: column; }
    input, select { font-size: 16px; }
  }
</style>
