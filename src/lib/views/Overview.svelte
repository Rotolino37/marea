<script lang="ts">
  import { mtable } from '../ui/mtable';
  import { t, tk } from '../i18n/index.svelte';
  import { app } from '../stores/app.svelte';
  import { dateIt, money, num, pct, qty, timeIt, tone } from '../core/format';
  import { exchangeOfSymbol, sessionState } from '../core/markets';
  import type { SeriesPoint } from '../core/engine';
  import Icon from '../ui/Icon.svelte';
  import PortfolioChart from '../ui/PortfolioChart.svelte';
  import Sparkline from '../ui/Sparkline.svelte';
  import Breakdown from '../ui/Breakdown.svelte';
  import Composition from '../ui/Composition.svelte';
  import Benchmarks from '../ui/Benchmarks.svelte';
  import Invest from './Invest.svelte';
  import Returns from '../ui/Returns.svelte';
  import TaxBag from '../ui/TaxBag.svelte';
  import { taxBag } from '../core/taxbag';
  import FireProgress from '../ui/FireProgress.svelte';
  let investOpen = $state(false);
  type OTab = 'summary' | 'returns' | 'compare';
  let otab = $state<OTab>((['summary', 'returns', 'compare'] as const).find((x) => x === app.settings.overview_tab) || 'summary');
  function setTab(x: OTab) { otab = x; app.saveSetting('overview_tab', x); }

  const RANGES = [['1M', 31], ['3M', 92], ['6M', 183], ['YTD', -1], ['1A', 366], ['MAX', 0]] as const;
  let range = $state<string>('MAX');
  let mode = $state<'value' | 'gain'>('value');
  type Style = 'smooth' | 'linear' | 'candle';
  let style = $state<Style>((['smooth', 'linear', 'candle'] as const).find((x) => x === app.settings.chart_style) || 'smooth');
  function setStyle(s: Style) { style = s; app.saveSetting('chart_style', s); }
  const STYLES: [Style, string, string][] = [['smooth', 'curve', tk('Montagna a curve')], ['linear', 'area', tk('Montagna a spigoli')], ['candle', 'candle', tk('Candele')]];
  const r = $derived(app.result);
  const cur = $derived(app.displayCurrency);

  const points = $derived.by<SeriesPoint[]>(() => {
    const s = r.series;
    if (!s.length) return [];
    const last = s[s.length - 1].d;
    let from = '';
    if (range === 'YTD') from = last.slice(0, 4) + '-01-01';
    else { const d = RANGES.find((x) => x[0] === range)![1]; if (d > 0) from = new Date(Date.parse(last) - d * 864e5).toISOString().slice(0, 10); }
    const cut = from ? s.filter((p) => p.d >= from) : s;
    const sel = cut.length >= 2 ? cut : s.slice(-2);
    if (cur === 'EUR') return sel;
    return sel.map((p) => { const value = app.disp(p.value, p.d), invested = app.disp(p.invested, p.d); return { ...p, value, invested, gain: value - invested }; });
  });

  const spark = (sym: string | null) => (sym ? (app.history[sym] || []).slice(-60).map((x) => x[1]) : []);
  const D = (v: number) => app.disp(v);
  /** Orario dell'ultimo scambio; "vecchio" se a borsa aperta è passata più di mezz'ora. */
  function lastTrade(sym: string | null) {
    const q = sym ? app.quotes[sym] : null;
    if (!q?.time) return null;
    const d = new Date(q.time * 1000), today = new Date();
    const sameDay = d.toDateString() === today.toDateString();
    const label = sameDay ? timeIt(q.time) : dateIt(d.toISOString().slice(0, 10));
    const ex = exchangeOfSymbol(sym!);
    void app.clock;
    const open = ex ? sessionState(ex, new Date(app.clock)).state === 'open' : false;
    return { label, old: open && Date.now() - d.getTime() > 30 * 60_000 };
  }
  const hasTax = $derived(taxBag(r, app.splits).events.length > 0);
  const updated = $derived(app.lastUpdate ? timeIt(app.lastUpdate / 1000) : '');
  const STATE: Record<string, [string, string]> = { stale: ['warn', tk('Ultimo prezzo salvato')], manual: ['acc', tk('Prezzo manuale')], unmapped: ['warn', tk('Da collegare')], missing: ['warn', tk('Prezzo assente')] };
</script>

<header class="page">
  <div>
    <h1>{t("Panoramica")}</h1>
    <p class="muted">{#if r.txs.length}{updated ? t('Prezzi aggiornati alle {x}', { x: updated }) : t('Prezzi in caricamento')} · {t('{n} movimenti dal {d}', { n: r.txs.length, d: dateIt(r.txs[0].date) })}{:else}{t("Nessun movimento importato")}{/if}</p>
  </div>
  {#if r.txs.length}
    <div class="row">
      {#if app.accounts.length > 1}
        <label class="sr" for="acc">{t("Conto")}</label>
        <select id="acc" value={String(app.account)} onchange={(e) => (app.account = e.currentTarget.value === 'all' ? 'all' : +e.currentTarget.value)}>
          <option value="all">{t("Tutti i conti")}</option>
          {#each app.accounts as a}<option value={String(a.id)}>{a.name}</option>{/each}
        </select>
      {/if}
      {#if r.positions.length}<button class="btn primary" onclick={() => (investOpen = true)}><Icon name="wallet" size={15} />{t("Investi un importo")}</button>{/if}
      <div class="seg" role="group" aria-label={t("Valuta")}>
        {#each ['EUR', 'USD'] as c}<button aria-pressed={cur === c} onclick={() => app.saveSetting('display_currency', c)}>{c === 'EUR' ? t('€ Euro') : t('$ Dollaro')}</button>{/each}
      </div>
    </div>
  {/if}
</header>

{#if !r.txs.length}
  <section class="card empty">
    <div class="ico"><Icon name="upload" size={26} /></div>
    <h2>{t("Importa l'estratto conto per iniziare")}</h2>
    <p class="muted">{t("Excel o CSV di Fineco, DEGIRO, Scalable Capital, Trade Republic, Revolut, Directa o di qualsiasi altra banca. Marea riconosce le colonne e gli acquisti di titoli.")}</p>
    <button class="btn primary" onclick={() => app.go({ name: 'import' })}><Icon name="upload" size={16} />{t("Importa movimenti")}</button>
  </section>
{:else}
  <div class="stack ov">
    {#if app.demo}
      <div class="banner"><Icon name="info" /><div><b>{t("Anteprima con dati di esempio.")}</b> {t("Prezzi e movimenti sono simulati. Nell'app desktop vedi i tuoi dati e le quotazioni reali.")}</div></div>
    {/if}
    {#if r.positions.some((p) => p.priceState === 'unmapped')}
      <div class="banner warn"><Icon name="alert" /><div><b>{t("Alcuni titoli non sono collegati a una borsa.")}</b> {t("Li valuto all'ultimo prezzo di acquisto.")} <a href="#/instruments">{t("Collegali ora")}</a></div></div>
    {/if}
    {#if app.marketError}
      <div class="banner warn"><Icon name="alert" /><div><b>{t("Quotazioni non raggiungibili.")}</b> {t("Uso l'ultimo prezzo salvato.")} <span class="faint">{app.marketError}</span></div></div>
    {/if}

    <div class="otabs seg" role="group" aria-label={t("Vista")}>
      <button aria-pressed={otab === 'summary'} onclick={() => setTab('summary')}>{t("Riepilogo")}</button>
      <button aria-pressed={otab === 'returns'} onclick={() => setTab('returns')}>{t("Rendimenti, costi e tasse")}</button>
      <button aria-pressed={otab === 'compare'} onclick={() => setTab('compare')}>{t("Confronto con gli indici")}</button>
    </div>

    {#if otab === 'summary'}
      <div class="cols">
        <div class="col">
            <section class="card hero" data-tour="chart">
              <div class="hero-h">
                <div>
                  <span class="label">{t("Valore del portafoglio")}</span>
                  <div class="big num">{money(D(r.value), cur)}</div>
                  {#if r.positions.some((p) => p.prev)}
                    <span class="chip {tone(r.dayChange)} num">{t('{a} · {b} oggi', { a: money(D(r.dayChange), cur, 2, true), b: pct(r.dayPct) })}</span>
                  {/if}
                </div>
                <div class="controls">
                  <div class="seg" role="group" aria-label={t("Cosa mostrare")}>
                    <button aria-pressed={mode === 'value'} onclick={() => (mode = 'value')}>{t("Valore e versato")}</button>
                    <button aria-pressed={mode === 'gain'} onclick={() => (mode = 'gain')}>{t("Guadagno")}</button>
                  </div>
                  <div class="seg icons" role="group" aria-label={t("Tipo di grafico")}>
                    {#each STYLES as [k, ic, l]}<button aria-pressed={style === k} onclick={() => setStyle(k)} title={t(l)} aria-label={t(l)}><Icon name={ic} size={16} /></button>{/each}
                  </div>
                  <div class="seg" role="group" aria-label={t("Periodo")}>
                    {#each RANGES as [k]}<button aria-pressed={range === k} onclick={() => (range = k)}>{k}</button>{/each}
                  </div>
                </div>
              </div>
              <PortfolioChart {points} {mode} {style} currency={cur} height={330} />
              <div class="legend">
                <div><span class="sw" style="background:var(--accent)"></span><span class="lbl">{t("Valore attuale")}</span><b class="num">{money(D(r.value), cur)}</b></div>
                <div><span class="sw dash"></span><span class="lbl">{t("Totale versato")}</span><b class="num">{money(D(r.invested), cur)}</b></div>
                <div><span class="sw" style="background:{r.gain < 0 ? 'var(--loss-line)' : 'var(--gain-line)'}"></span><span class="lbl">{t("Guadagno lordo")}</span><b class="num {tone(r.gain)}">{money(D(r.gain), cur, 2, true)} <small>{pct(r.gainPct)}</small></b></div>
                <div><span class="sw ring"></span><span class="lbl">{t("Netto stimato")}</span><b class="num {tone(r.net)}">{money(D(r.net), cur, 2, true)}</b><span class="faint small">{t('dopo {x} di imposta al {r}', { x: money(D(r.taxEstimate), cur, 0), r: pct(r.taxRate, 0, false) })}</span></div>
              </div>
            </section>
          <FireProgress result={r} />
          <section class="card comp"><Composition result={r} /></section>
        </div>
        <div class="col">
            <section class="card pos" data-tour="positions">
              <div class="card-h"><h2>{t("Posizioni")}</h2><span class="hint">{t("Clicca un titolo per la scheda completa")}</span></div>
              {#if !r.positions.length}
                <div class="card-b muted">{t("Nessuna posizione aperta.")}</div>
              {:else}
                <div class="tbl-wrap"><table class="tbl" use:mtable>
                  <thead><tr><th>{t("Strumento")}</th><th class="n">{t("Quantità")}</th><th class="n">{t("Prezzo medio")}</th><th class="n">{t("Prezzo")}</th><th class="n">{t("Oggi")}</th><th class="n">{t("Valore")}</th><th class="n">{t("Guadagno")}</th><th class="n">{t("Peso")}</th><th><span class="sr">{t("Ultimi 60 giorni")}</span></th></tr></thead>
                  <tbody>
                    {#each r.positions as p (p.key)}
                      {@const ex = p.symbol ? exchangeOfSymbol(p.symbol) : null}
                      <tr class="click" onclick={() => app.go({ name: 'asset', key: p.key })} onkeydown={(e) => e.key === 'Enter' && app.go({ name: 'asset', key: p.key })} tabindex="0">
                        <td>
                          <span class="nm">{p.name}</span>
                          <span class="sub">{p.symbol || t('senza simbolo')}{ex ? ` · ${t(ex.short)}` : ''}{#if STATE[p.priceState]} <span class="tag {STATE[p.priceState][0]}">{t(STATE[p.priceState][1])}</span>{/if}</span>
                        </td>
                        <td class="n num">{qty(p.qty)}</td>
                        <td class="n num">{money(D(p.avg), cur)}</td>
                        <td class="n num">{money(D(p.price), cur)}{#if lastTrade(p.symbol)}{@const lt = lastTrade(p.symbol)!}<span class="sub" class:warnt={lt.old} title={lt.old ? t('Ultimo scambio alle {x}: sui titoli poco scambiati la banca può valorizzare a un prezzo diverso (denaro del market maker).', { x: lt.label }) : t('Orario dell’ultimo scambio')}>{lt.label}</span>{/if}</td>
                        <td class="n num {tone(p.dayPct)}">{p.dayPct == null ? '–' : pct(p.dayPct)}</td>
                        <td class="n num">{money(D(p.value), cur)}</td>
                        <td class="n num {tone(p.gain)}"><b>{money(D(p.gain), cur, 2, true)}</b><span class="sub {tone(p.gain)}">{pct(p.gainPct)}</span></td>
                        <td class="n num">{num(p.weight, 1)}%</td>
                        <td class="spark"><Sparkline values={spark(p.symbol)} /></td>
                      </tr>
                    {/each}
                  </tbody>
                </table></div>
              {/if}
            </section>
          <section class="card comp"><div class="card-h"><h2>{t("Dettaglio del risultato")}</h2></div><div class="card-b"><Breakdown result={r} /></div></section>
        </div>
      </div>
    {:else if otab === 'returns'}
      <div class="cols" class:one={!hasTax}>
        <div class="col"><section class="card"><Returns result={r} /></section></div>
        {#if hasTax}<div class="col"><TaxBag result={r} /></div>{/if}
      </div>
    {:else}
      <Benchmarks result={r} />
    {/if}
  </div>
{/if}

<Invest bind:open={investOpen} />

<style>
  .page { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; margin-bottom: 20px; flex-wrap: wrap; }
  .page p { margin-top: 4px; font-size: 13.5px; }
  .row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
  .stack { display: grid; gap: 18px; }
  .stack > * { min-width: 0; }
  .otabs { justify-self: start; }
  /* due colonne indipendenti sugli schermi larghi: le schede non lasciano buchi fra una riga e l'altra */
  .ov { container-type: inline-size; }
  .cols { display: grid; gap: 18px; align-items: start; }
  .col { display: grid; gap: 18px; min-width: 0; }
  .col > * { min-width: 0; }
  @container (min-width: 1280px) { .cols { grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); } .cols.one { grid-template-columns: 1fr; } }
  .pos { container-type: inline-size; }
  .pos .nm { display: block; max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pos .sub { white-space: nowrap; }
  @container (max-width: 860px) { .pos .spark, .pos th:last-child { display: none; } }
  .comp { container-type: inline-size; }
  .hero { padding: 20px 20px 8px; }
  .hero-h { display: flex; justify-content: space-between; gap: 16px; flex-wrap: wrap; align-items: flex-start; margin-bottom: 8px; }
  .big { font-size: 42px; font-weight: 680; letter-spacing: -0.035em; line-height: 1.1; margin: 4px 0 8px; }
  .chip { display: inline-flex; font-size: 12.5px; font-weight: 600; padding: 3px 10px; border-radius: 99px; background: var(--surface-2); }
  .chip.up { background: var(--gain-soft); } .chip.down { background: var(--loss-soft); }
  .seg.icons button { padding: 0 8px; display: grid; place-items: center; }
  .controls { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
  .legend { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); border-top: 1px solid var(--line); margin: 6px -20px 0; }
  .legend > div { padding: 14px 20px 14px; display: grid; grid-template-columns: auto 1fr; column-gap: 9px; align-items: center; }
  .legend > div + div { border-left: 1px solid var(--line); }
  .legend .lbl { font-size: 12.5px; color: var(--text-2); font-weight: 550; }
  .legend b { grid-column: 2; font-size: 17px; font-weight: 640; letter-spacing: -0.015em; }
  .legend b small { font-size: 12px; font-weight: 600; }
  .legend .small { grid-column: 2; font-size: 11.5px; }
  .sw { width: 12px; height: 3px; border-radius: 2px; }
  .sw.dash { background: repeating-linear-gradient(90deg, var(--invested) 0 4px, transparent 4px 7px); }
  .sw.ring { width: 9px; height: 9px; border-radius: 50%; border: 2px solid var(--text-3); }
  .nm { font-weight: 600; }
  .spark { width: 110px; }
  .grid2 { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); gap: 18px; align-items: start; }
  .empty { padding: 56px 24px; display: grid; gap: 12px; justify-items: center; text-align: center; }
  .empty p { max-width: 52ch; }
  .ico { width: 54px; height: 54px; border-radius: 14px; background: var(--accent-soft); color: var(--accent-2); display: grid; place-items: center; margin-bottom: 4px; }
  @media (max-width: 1100px) { .legend { grid-template-columns: 1fr 1fr; } .legend > div:nth-child(3) { border-left: 0; } .legend > div:nth-child(n + 3) { border-top: 1px solid var(--line); } .grid2 { grid-template-columns: 1fr; } }
  .warnt { color: var(--warn) !important; }
  .legend > div { min-width: 0; }
  @media screen and (max-width: 420px) { .legend > div { padding: 12px 12px; column-gap: 7px; } .legend b { font-size: 15px; } .big { font-size: 34px; } .hero { padding: 16px 14px 6px; } .legend { margin: 6px -14px 0; } }
</style>
