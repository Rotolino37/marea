<script lang="ts">
  import { mtable } from './mtable';
  import { app } from '../stores/app.svelte';
  import { t } from '../i18n/index.svelte';
  import type { PortfolioResult } from '../core/engine';
  import { yearlyReturns } from '../core/returns';
  import { pct, tone } from '../core/format';

  let { result: r }: { result: PortfolioResult } = $props();
  const inflation = $derived.by(() => { try { return +JSON.parse(app.settings.plan || '{}').inflation || 2; } catch { return 2; } });
  const R = $derived(yearlyReturns(r.series, inflation));
</script>

<div class="card-h"><div><h2>{t('Rendimenti')}</h2>
  <p class="hint">{t('Time-weighted: quanto hanno reso i titoli, indipendentemente da quando hai versato. Money-weighted: il tuo rendimento effettivo, che tiene conto dei tempi dei versamenti. Reale: al netto di un’inflazione del {x}% annuo.', { x: inflation })}</p></div></div>
<div class="tbl-wrap"><table class="tbl" use:mtable>
  <thead><tr><th>{t('Anno')}</th><th class="n">{t('Time-weighted')}</th><th class="n">{t('Money-weighted')}</th><th class="n">{t('Reale')}</th></tr></thead>
  <tbody>
    {#each R.years as y (y.year)}
      <tr><td>{y.year}{#if y.partial} <span class="faint small">{t('(parziale)')}</span>{/if}</td>
        <td class="n num {tone(y.twr)}">{pct(y.twr, 2)}</td><td class="n num {tone(y.mwr)}">{pct(y.mwr, 2)}</td><td class="n num {tone(y.real)}">{pct(y.real, 2)}</td></tr>
    {/each}
  </tbody>
  <tfoot>
    <tr><td><b>{t('Dall’inizio')}</b></td><td class="n num {tone(R.twrTotal)}"><b>{pct(R.twrTotal, 2)}</b>{#if R.twrAnn != null}<span class="sub">{t('{x} annuo', { x: pct(R.twrAnn, 2) })}</span>{/if}</td>
      <td class="n num {tone(R.mwr)}"><b>{R.mwr != null ? t('{x} annuo', { x: pct(R.mwr, 2) }) : '–'}</b></td><td></td></tr>
  </tfoot>
</table></div>

<style>
  .card-h p { margin-top: 4px; max-width: 90ch; }
  .n { text-align: right; }
  .small { font-size: 12px; }
  .sub { display: block; font-size: 12px; color: var(--text-3); font-weight: 400; }
  tfoot td { border-top: 1px solid var(--line-2); }
</style>
