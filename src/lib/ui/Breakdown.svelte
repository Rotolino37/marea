<script lang="ts">
  import { t } from '../i18n/index.svelte';
  import { app } from '../stores/app.svelte';
  import type { PortfolioResult } from '../core/engine';
  import { money, pct, tone } from '../core/format';
  import { annualCosts, STAMP_DUTY } from '../core/costs';
  let { result: r }: { result: PortfolioResult } = $props();
  const cur = $derived(app.displayCurrency);
  const D = (v: number) => app.disp(v);
  // commissioni, bollo, Tobin tax, ritenute e imposte già pagate: quanto ti è costato finora investire
  const yearly = $derived(annualCosts(r));
  const costs = $derived(r.fees + Object.values(r.taxes).reduce((s, v) => s + v, 0));
  const extra = $derived.by(() => {
    const e: [string, number][] = [];
    if (Math.abs(r.realized) > 0.005) e.push([t('Plusvalenze già realizzate'), r.realized]);
    if (Math.abs(r.dividends) > 0.005) e.push([t('Dividendi incassati'), r.dividends]);
    if (Math.abs(r.interest) > 0.005) e.push([t('Interessi'), r.interest]);
    for (const [k, v] of Object.entries(r.taxes)) if (Math.abs(v) > 0.005) e.push([t(k), v]);
    if (Math.abs(r.fees) > 0.005) e.push([t('Commissioni e canoni'), r.fees]);
    if (Math.abs(r.other) > 0.005) e.push([t('Altri movimenti'), r.other]);
    return e;
  });
</script>

<div class="bd"><div class="cols">
<div class="rows">
  <div><span>{t("Totale versato")}</span><b class="num">{money(D(r.invested), cur)}</b></div>
  <div><span>{t("Valore dei titoli")}</span><b class="num">{money(D(r.valueHoldings), cur)}</b></div>
  {#if Math.abs(r.cash) > 0.5}<div><span>{t("Liquidità sul conto")}</span><b class="num">{money(D(r.cash), cur)}</b></div>{/if}
  <div class="tot"><span>{t("Valore totale")}</span><b class="num">{money(D(r.value), cur)}</b></div>
  <div><span>{t("Guadagno lordo")}</span><b class="num {tone(r.gain)}">{money(D(r.gain), cur, 2, true)} ({pct(r.gainPct)})</b></div>
  <div><span>{t('Imposta stimata sulle plusvalenze latenti ({x})', { x: pct(r.taxRate, 0, false) })}</span><b class="num down">{money(-D(r.taxEstimate), cur)}</b></div>
  <div class="tot"><span>{t("Guadagno netto stimato")}</span><b class="num {tone(r.net)}">{money(D(r.net), cur, 2, true)}</b></div>
</div>
<div class="rows">
  <p class="sec">{t("Costi annui stimati")}</p>
  <div><span>{t("Costo dei fondi (TER)")}{#if yearly.missing}<small class="faint"> · {t("TER mancante per alcuni titoli")}</small>{/if}</span><b class="num down">{money(-D(yearly.ter), cur)}</b></div>
  <div><span>{t('Imposta di bollo ({x})', { x: pct(STAMP_DUTY, 1, false) })}</span><b class="num down">{money(-D(yearly.stamp), cur)}</b></div>
  <div><span>{t("Commissioni degli ultimi 12 mesi")}</span><b class="num {yearly.fees > 0.005 ? 'down' : ''}">{money(yearly.fees > 0.005 ? -D(yearly.fees) : 0, cur)}</b></div>
  <div class="tot"><span>{t("Totale all'anno")}</span><b class="num down">{money(-D(yearly.total), cur)} <small class="faint">({pct(yearly.pct, 2, false)})</small></b></div>
{#if extra.length}
    <p class="sec">{t("Già compresi nel valore")}</p>
    {#each extra as [k, v]}<div><span>{k}</span><b class="num {tone(v)}">{money(D(v), cur, 2, true)}</b></div>{/each}
    {#if costs < -0.005}<div class="tot"><span>{t("Costi e imposte pagati")}</span><b class="num down">{money(D(costs), cur, 2, true)}</b></div>{/if}
{/if}
</div>
</div></div>

<style>
  .rows > div { display: flex; justify-content: space-between; gap: 16px; padding: 9px 0; border-bottom: 1px solid var(--line); font-size: 13.5px; }
  .rows > div span { color: var(--text-2); }
  .rows > div b { font-weight: 560; white-space: nowrap; }
  .rows > div.tot { border-top: 1px solid var(--line-2); border-bottom: 0; padding-top: 12px; margin-top: 2px; }
  .rows > div.tot span, .rows > div.tot b { color: var(--text); font-weight: 650; }
  .rows > div:last-child { border-bottom: 0; }
  .sec { font-size: 12px; font-weight: 600; color: var(--text-3); margin: 16px 0 2px; }
  .bd { container-type: inline-size; }
  @container (min-width: 720px) {
    .cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); column-gap: 48px; align-items: start; }
    .cols .rows > .sec:first-child { margin-top: 0; padding: 9px 0; border-bottom: 1px solid var(--line); }
  }
</style>
