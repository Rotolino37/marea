<script lang="ts">
  import { app } from '../stores/app.svelte';
  import { t } from '../i18n/index.svelte';
  import type { PortfolioResult } from '../core/engine';
  import { taxBag } from '../core/taxbag';
  import { money } from '../core/format';

  let { result: r }: { result: PortfolioResult } = $props();
  const b = $derived(taxBag(r, app.splits));
  const cur = $derived(app.displayCurrency);
</script>

{#if b.events.length}
  <section class="card">
    <div class="card-h"><div><h2>{t('Zainetto fiscale')}</h2>
      <p class="hint">{t('Stima con il prezzo medio ponderato. Il saldo ufficiale è nel rendiconto della banca (regime amministrato).')}</p></div></div>
    <div class="grid">
      <div class="big"><span class="label">{t('Minusvalenze compensabili')}</span><b class="num">{money(app.disp(b.available), cur)}</b>
        <span class="hint">{t('Si recuperano con plusvalenze su azioni, ETC, certificati e obbligazioni. Le plusvalenze sugli ETF non le compensano.')}</span></div>
      <div class="list">
        {#each b.credits as c}
          <div><span>{t('Generate nel {y}', { y: c.year })}</span><b class="num">{money(app.disp(c.left), cur)}</b><span class="faint">{t('scadono il 31/12/{y}', { y: c.expires })}</span></div>
        {:else}
          <div><span class="muted">{t('Nessuna minusvalenza ancora utilizzabile.')}</span></div>
        {/each}
        {#if b.etfGains > 0.005}<div><span>{t('Plusvalenze su ETF (già tassate, non compensabili)')}</span><b class="num">{money(app.disp(b.etfGains), cur)}</b><span></span></div>{/if}
        {#if b.expired > 0.005}<div><span>{t('Minusvalenze scadute')}</span><b class="num muted">{money(app.disp(b.expired), cur)}</b><span></span></div>{/if}
      </div>
    </div>
  </section>
{/if}

<style>
  .card-h p { margin-top: 4px; }
  .grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr); gap: 24px; padding: 14px 20px 18px; }
  .big { display: grid; gap: 4px; align-content: start; }
  .big b { font-size: 26px; font-weight: 680; }
  .list > div { display: grid; grid-template-columns: minmax(0, 1fr) auto 150px; gap: 12px; padding: 8px 0; border-bottom: 1px solid var(--line); font-size: 13.5px; }
  .list > div:last-child { border-bottom: 0; }
  .list span:last-child { text-align: right; font-size: 12.5px; }
  @media (max-width: 900px) { .grid { grid-template-columns: 1fr; } }
</style>
