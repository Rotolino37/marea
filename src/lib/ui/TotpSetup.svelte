<script lang="ts">
  // Registrazione del codice TOTP: QR, chiave da copiare a mano, link per il telefono.
  import { t } from '../i18n/index.svelte';

  let { otpauth, secret, code = $bindable('') }: { otpauth: string; secret: string; code?: string } = $props();
  let qr = $state('');
  let copied = $state(false);
  $effect(() => {
    const u = otpauth;
    import('qrcode').then((m) => m.default.toString(u, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0b1220', light: '#ffffff' } })).then((s) => (qr = s));
  });
  const grouped = $derived(secret.match(/.{1,4}/g)?.join(' ') || secret);
  async function copy() { try { await navigator.clipboard.writeText(secret); copied = true; setTimeout(() => (copied = false), 1500); } catch { /* */ } }
</script>

<div class="totp">
  <p class="hint">{t('Inquadra il codice con un’app di autenticazione (Aegis, 2FAS, Google o Microsoft Authenticator, Bitwarden, 1Password), poi scrivi il codice di 6 cifre che ti mostra.')}</p>
  <div class="pair">
    <div class="qr" aria-label={t('Codice QR per l’app di autenticazione')}>{@html qr}</div>
    <div class="side">
      <span class="label">{t('Chiave da inserire a mano')}</span>
      <button type="button" class="key num" onclick={copy} title={t('Copia')}>{grouped}</button>
      <span class="hint">{copied ? t('Copiata.') : t('Tocca per copiare.')}</span>
      <a class="btn sm phone" href={otpauth}>{t('Apri nell’app sul telefono')}</a>
    </div>
  </div>
  <div class="field"><label for="tc">{t('Codice di 6 cifre')}</label><input id="tc" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="123456" bind:value={code} /></div>
</div>

<style>
  .totp { display: grid; gap: 12px; }
  .pair { display: grid; grid-template-columns: 148px minmax(0, 1fr); gap: 14px; align-items: center; }
  .qr { width: 148px; height: 148px; background: #fff; border-radius: var(--r-sm); border: 1px solid var(--line); padding: 6px; }
  .qr :global(svg) { width: 100%; height: 100%; display: block; }
  .side { display: grid; gap: 6px; min-width: 0; }
  .key { font-size: 12.5px; letter-spacing: 0.04em; text-align: left; background: var(--surface-2); border: 1px solid var(--line); border-radius: var(--r-sm); padding: 8px 10px; overflow-wrap: anywhere; cursor: pointer; color: var(--text); }
  .phone { justify-self: start; text-decoration: none; color: var(--text); }
  @media (max-width: 420px) { .pair { grid-template-columns: 1fr; justify-items: center; } .side { justify-items: center; text-align: center; } .key { text-align: center; } }
</style>
