<script lang="ts">
  import { mtable } from '../ui/mtable';
  import { t } from '../i18n/index.svelte';
  import { app } from '../stores/app.svelte';
  import { dateIt, money, num, pct, qty, tone } from '../core/format';
  import { today } from '../core/engine';
  import Breakdown from '../ui/Breakdown.svelte';
  import Allocation from '../ui/Allocation.svelte';
  import Icon from '../ui/Icon.svelte';
  import Logo from '../ui/Logo.svelte';
  import PortfolioChart from '../ui/PortfolioChart.svelte';

  const r = $derived(app.result);
  const cur = $derived(app.displayCurrency);
  const D = (v: number) => app.disp(v);
  const deposits = $derived(r.txs.filter((t) => t.kind === 'deposit'));
  const accName = $derived(app.account === 'all' ? (app.accounts.length > 1 ? t('Tutti i conti') : app.accounts[0]?.name || '') : app.accounts.find((a) => a.id === app.account)?.name || '');
  const pts = $derived(cur === 'EUR' ? r.series : r.series.map((p) => { const value = app.disp(p.value, p.d), invested = app.disp(p.invested, p.d); return { ...p, value, invested, gain: value - invested }; }));
  const maxv = $derived(Math.max(r.invested, r.value, 1));
</script>

<header class="page noprint">
  <div><h1>{t("Report")}</h1><p class="muted">{t("Riepilogo da stampare o salvare in PDF, con i prezzi di adesso.")}</p></div>
  <button class="btn primary" onclick={() => window.print()}><Icon name="print" size={16} />{t("Stampa o salva PDF")}</button>
</header>

{#if !r.txs.length}
  <div class="card pad muted">{t("Nessun dato da riportare.")} <a href="#/import">{t("Importa un estratto conto")}</a></div>
{:else}
  <article class="paper">
    <div class="rh"><span class="brand"><Logo size={22} />Marea</span><span>{t('Report investimenti')}{accName ? ` · ${accName}` : ''} · {t('al {d}', { d: dateIt(today()) })}</span></div>
    <section class="hero">
      <div>
        <span class="label">{t("Guadagno netto stimato")}</span>
        <div class="v num {tone(r.net)}">{money(D(r.net), cur, 2, true)}</div>
        <p class="note">{t('Lordo {g} ({p}), meno {x} di imposta stimata al {r} sulle plusvalenze non ancora realizzate.', { g: money(D(r.gain), cur, 2, true), p: pct(r.gainPct), x: money(D(r.taxEstimate), cur), r: pct(r.taxRate, 0, false) })}</p>
      </div>
      <div class="bars">
        {#each [[t('Totale versato'), r.invested, 'var(--invested)'], [t('Valore attuale'), r.value, 'var(--accent)'], [t('Guadagno lordo'), Math.abs(r.gain), r.gain >= 0 ? 'var(--gain-line)' : 'var(--loss-line)']] as [l, v, c]}
          <div><div class="bl"><span>{l}</span><b class="num">{money(D(v as number), cur)}</b></div><div class="bt"><i style="width:{Math.min(100, ((v as number) / maxv) * 100)}%;background:{c}"></i></div></div>
        {/each}
      </div>
    </section>
    <section class="pb"><h2>{t("Valore e versato nel tempo")}</h2><PortfolioChart points={pts} mode="value" currency={cur} height={250} /></section>
    <section class="pb">
      <h2>{t("Posizioni")}</h2>
      <table class="tbl" use:mtable>
        <thead><tr><th>{t("Strumento")}</th><th class="n">{t("Quantità")}</th><th class="n">{t("Prezzo medio")}</th><th class="n">{t("Prezzo")}</th><th class="n">{t("Valore")}</th><th class="n">{t("Guadagno")}</th><th class="n">{t("Peso")}</th></tr></thead>
        <tbody>{#each r.positions as p}
          <tr><td><b>{p.name}</b><span class="sub">{p.symbol || ''}</span></td><td class="n num">{qty(p.qty)}</td><td class="n num">{money(D(p.avg), cur)}</td><td class="n num">{money(D(p.price), cur)}</td><td class="n num">{money(D(p.value), cur)}</td><td class="n num {tone(p.gain)}">{money(D(p.gain), cur, 2, true)}<span class="sub">{pct(p.gainPct)}</span></td><td class="n num">{num(p.weight, 1)}%</td></tr>
        {/each}</tbody>
      </table>
    </section>
    <div class="two pb">
      <section><h2>{t("Composizione")}</h2><Allocation result={r} /></section>
      <section><h2>{t("Dettaglio")}</h2><Breakdown result={r} /></section>
    </div>
    <p class="note">{t('{n} versamenti dal {a} al {b}.', { n: deposits.length, a: dateIt(deposits[0]?.date || r.txs[0].date), b: dateIt(deposits[deposits.length - 1]?.date || r.txs[r.txs.length - 1].date) })} {t('Prezzo medio di carico calcolato sui movimenti importati. L’imposta è una stima e non sostituisce il calcolo del tuo intermediario.')}</p>
  </article>
{/if}

<style>
  .page { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; margin-bottom: 20px; flex-wrap: wrap; }
  .page p { margin-top: 4px; font-size: 13.5px; }
  .pad { padding: 28px; }
  .paper { background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-lg); padding: 40px 44px; display: grid; gap: 30px; max-width: 900px; margin: 0 auto; }
  .paper > * { min-width: 0; }
  .paper h2 { margin-bottom: 12px; }
  .rh { display: flex; justify-content: space-between; align-items: center; font-size: 12.5px; color: var(--text-2); border-bottom: 1px solid var(--line); padding-bottom: 14px; }
  .brand { display: inline-flex; gap: 8px; align-items: center; font-weight: 700; font-size: 15px; color: var(--text); }
  .hero { display: grid; grid-template-columns: 1.1fr 1fr; gap: 28px; align-items: center; border: 1px solid var(--line); border-radius: var(--r-lg); padding: 22px 24px; }
  .v { font-size: 40px; font-weight: 700; letter-spacing: -0.03em; line-height: 1.1; margin: 6px 0 8px; }
  .note { font-size: 12.5px; color: var(--text-3); }
  .bars { display: grid; gap: 12px; }
  .bl { display: flex; justify-content: space-between; font-size: 13.5px; margin-bottom: 5px; }
  .bt { height: 8px; border-radius: 99px; background: var(--surface-3); overflow: hidden; }
  .bt i { display: block; height: 100%; border-radius: 99px; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 28px; }
  .two > *, .hero > * { min-width: 0; }
  .pb { break-inside: avoid; }
  @media screen and (max-width: 760px) { .paper { padding: 18px 14px; gap: 22px; } .hero, .two { grid-template-columns: minmax(0, 1fr); gap: 16px; } .hero { padding: 16px; } .v { font-size: 32px; } .rh { flex-wrap: wrap; gap: 6px; } }
  @media print {
    @page { size: A4; margin: 14mm; }
    .paper { border: 0; padding: 0; max-width: none; gap: 22px; }
  }
</style>
