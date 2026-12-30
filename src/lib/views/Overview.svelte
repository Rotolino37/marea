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
  import Figure from '../ui/Figure.svelte';
  import { moneyWeighted } from '../core/planParams';
  import Returns from '../ui/Returns.svelte';
  import TaxBag from '../ui/TaxBag.svelte';
  import { taxBag } from '../core/taxbag';
  import FireProgress from '../ui/FireProgress.svelte';
  import { bands, move, parseLayout, type Layout, type Slot } from '../core/layout';
  let investOpen = $state(false);
  type OTab = 'summary' | 'returns' | 'compare';
  let otab = $state<OTab>((['summary', 'returns', 'compare'] as const).find((x) => x === app.settings.overview_tab) || 'summary');
  function setTab(x: OTab) { otab = x; app.saveSetting('overview_tab', x); }

  const RANGES = [[tk('1M'), 31], [tk('3M'), 92], [tk('6M'), 183], [tk('YTD'), -1], [tk('1A'), 366], [tk('MAX'), 0]] as const;
  let range = $state<string>('MAX');
  let mode = $state<'value' | 'gain'>('value');
  type Style = 'smooth' | 'linear' | 'candle';
  let style = $state<Style>((['smooth', 'linear', 'candle'] as const).find((x) => x === app.settings.chart_style) || 'smooth');
  function setStyle(s: Style) { style = s; app.saveSetting('chart_style', s); }
  const STYLES: [Style, string, string][] = [['smooth', 'curve', tk('Montagna a curve')], ['linear', 'area', tk('Montagna a spigoli')], ['candle', 'candle', tk('Candele')]];
  const r = $derived(app.result);
  const cur = $derived(app.displayCurrency);
  const mwr = $derived(r.txs.length && Date.now() - Date.parse(r.txs[0].date) > 90 * 864e5 ? moneyWeighted(r) : null);

  const points = $derived.by<SeriesPoint[]>(() => {
    const s = r.series;
    if (!s.length) return [];
    const last = s[s.length - 1].d;
    let from = '';
    if (range === 'YTD') from = `${+last.slice(0, 4) - 1}-12-31`;
    else { const d = RANGES.find((x) => x[0] === range)![1]; if (d > 0) from = new Date(Date.parse(last) - d * 864e5).toISOString().slice(0, 10); }
    const cut = from ? s.filter((p) => p.d >= from) : s;
    const sel = cut.length >= 2 ? cut : s.slice(-2);
    if (cur === 'EUR') return sel;
    return sel.map((p) => { const value = app.disp(p.value, p.d), invested = app.disp(p.invested, p.d); return { ...p, value, invested, gain: value - invested }; });
  });

  const spark = (sym: string | null) => (sym ? (app.history[sym] || []).slice(-60).map((x) => x[1]) : []);
  const D = (v: number) => app.disp(v);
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
  const DEFAULTS: Record<'summary' | 'returns', Layout> = {
    summary: { ratio: 0.51, chartHeight: 'm', widgets: [{ id: 'chart', slot: 'full' }, { id: 'positions', slot: 'full' }, { id: 'comp', slot: 'left' }, { id: 'breakdown', slot: 'right' }, { id: 'fire', slot: 'right' }] },
    returns: { ratio: 0.5, widgets: [{ id: 'returns', slot: 'left' }, { id: 'taxbag', slot: 'right' }] },
  };
  const NAMES: Record<string, string> = {
    chart: tk('Valore del portafoglio'), fire: tk('Verso la libertà finanziaria'), comp: tk('Composizione'), positions: tk('Posizioni'),
    breakdown: tk('Dettaglio del risultato'), returns: tk('Rendimenti'), taxbag: tk('Zainetto fiscale'),
  };
  const layoutKey = (tab: 'summary' | 'returns') => `layout_${tab}`;
  const layouts = $derived({ summary: parseLayout(app.settings[layoutKey('summary')], DEFAULTS.summary), returns: parseLayout(app.settings[layoutKey('returns')], DEFAULTS.returns) });
  let editing = $state(false);
  const editTab = $derived<'summary' | 'returns'>(otab === 'returns' ? 'returns' : 'summary');
  const saveLayout = (tab: 'summary' | 'returns', l: Layout) => app.saveSetting(layoutKey(tab), JSON.stringify(l));
  const setSlot = (id: string, slot: Slot) => { const l = layouts[editTab]; saveLayout(editTab, { ...l, widgets: l.widgets.map((w) => (w.id === id ? { ...w, slot } : w)) }); };
  const toggle = (id: string) => { const l = layouts[editTab]; saveLayout(editTab, { ...l, widgets: l.widgets.map((w) => (w.id === id ? { ...w, hidden: !w.hidden } : w)) }); };
  const chartH = $derived(({ s: 260, m: 340, l: 460 } as const)[layouts.summary.chartHeight || 'm']);

  let dragRatio = $state<number | null>(null);
  function startDrag(e: PointerEvent, tab: 'summary' | 'returns') {
    e.preventDefault();
    document.body.style.userSelect = 'none';
    const band = (e.currentTarget as HTMLElement).parentElement!;
    const rect = band.getBoundingClientRect();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const onMove = (ev: PointerEvent) => { dragRatio = Math.min(0.75, Math.max(0.25, (ev.clientX - rect.left) / rect.width)); };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp);
      document.body.style.userSelect = '';
      if (dragRatio != null) saveLayout(tab, { ...layouts[tab], ratio: Math.round(dragRatio * 100) / 100 });
      dragRatio = null;
    };
    window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp);
  }
  const STATE: Record<string, [string, string]> = { stale: ['warn', tk('Ultimo prezzo salvato')], manual: ['acc', tk('Prezzo manuale')], unmapped: ['warn', tk('Da collegare')], missing: ['warn', tk('Prezzo assente')] };
</script>

<header class="page">
  <h1>{t("Panoramica")}</h1>
  {#if r.positions.length}
    <div class="row">
      {#if otab !== 'compare'}<button class="btn ghost" aria-pressed={editing} onclick={() => (editing = !editing)}><Icon name="tune" size={16} />{t("Personalizza")}</button>{/if}
      <button class="btn primary" onclick={() => (investOpen = true)}>{t('Investi')}</button>
    </div>
  {/if}
</header>

{#if !r.txs.length}
  <section class="card empty">
    <div class="ico"><Icon name="upload" size={26} /></div>
    <h2>{t("Importa l'estratto conto per iniziare")}</h2>
    <p class="muted">{t('Excel o CSV di Fineco, DEGIRO, Scalable Capital, Trade Republic, Revolut, Directa o di un’altra banca.')}</p>
    <button class="btn primary" onclick={() => app.go({ name: 'import' })}><Icon name="upload" size={16} />{t("Importa movimenti")}</button>
  </section>
{:else}
  <div class="stack ov">
    {#if app.demo}
      <div class="banner"><Icon name="info" /><div>{t('Dati di esempio, con prezzi simulati.')}</div></div>
    {/if}
    {#if r.positions.some((p) => p.priceState === 'unmapped')}
      <div class="banner warn"><Icon name="alert" /><div>{t('Alcuni titoli non sono collegati a una borsa: valgono all’ultimo prezzo di acquisto.')} <a href="#/instruments">{t('Collega')}</a></div></div>
    {/if}
    {#if app.marketError}
      <div class="banner warn"><Icon name="alert" /><div>{t('Quotazioni non raggiungibili: in uso l’ultimo prezzo salvato.')} <span class="faint">{app.marketError}</span></div></div>
    {/if}

    <div class="tabs" role="tablist" aria-label={t("Vista")}>
      <button role="tab" aria-selected={otab === 'summary'} onclick={() => setTab('summary')}>{t("Riepilogo")}</button>
      <button role="tab" aria-selected={otab === 'returns'} onclick={() => setTab('returns')}>{t('Rendimenti e fisco')}</button>
      <button role="tab" aria-selected={otab === 'compare'} onclick={() => setTab('compare')}>{t('Confronto')}</button>
    </div>

    {#snippet widget(id: string)}
      {#if id === 'chart'}
            <section class="card hero" data-tour="chart">
              <div class="figs">
                <div class="lead">
                  <span class="label">{t("Valore del portafoglio")}</span>
                  <div class="big num"><Figure value={D(r.value)} {cur} /></div>
                  {#if r.positions.some((p) => p.prev)}<p class="num {tone(r.dayChange)}">{money(D(r.dayChange), cur, 2, true)} ({pct(r.dayPct)}) <span class="faint">{t('oggi')}</span></p>{/if}
                </div>
                <dl>
                  <div><dt><i class="dash"></i>{t('Versato')}</dt><dd class="num">{money(D(r.invested), cur)}</dd></div>
                  <div><dt><i class:neg={r.gain < 0}></i>{t("Guadagno lordo")}</dt><dd class="num {tone(r.gain)}">{money(D(r.gain), cur, 2, true)}<span>{pct(r.gainPct)}</span></dd></div>
                  <div><dt>{t("Netto stimato")}</dt><dd class="num {tone(r.net)}">{money(D(r.net), cur, 2, true)}<span class="faint">{t('imposta {x}', { x: money(D(r.taxEstimate), cur, 0) })}</span></dd></div>
                  {#if mwr != null}<div><dt>{t('Rendimento annuo')}</dt><dd class="num {tone(mwr)}">{pct(mwr)}</dd></div>{/if}
                  {#if r.hasCashFlows}<div><dt>{t('Liquidità')}</dt><dd class="num">{money(D(r.cash), cur)}</dd></div>{/if}
                </dl>
              </div>
              <div class="plot">
                <div class="controls">
                  <div class="seg" role="group" aria-label={t("Periodo")}>
                    {#each RANGES as [k]}<button aria-pressed={range === k} onclick={() => (range = k)}>{t(k)}</button>{/each}
                  </div>
                  <span class="grow"></span>
                  <div class="seg" role="group" aria-label={t("Cosa mostrare")}>
                    <button aria-pressed={mode === 'value'} onclick={() => (mode = 'value')}>{t('Valore')}</button>
                    <button aria-pressed={mode === 'gain'} onclick={() => (mode = 'gain')}>{t("Guadagno")}</button>
                  </div>
                  <div class="seg icons" role="group" aria-label={t("Tipo di grafico")}>
                    {#each STYLES as [k, ic, l]}<button aria-pressed={style === k} onclick={() => setStyle(k)} title={t(l)} aria-label={t(l)}><Icon name={ic} size={16} /></button>{/each}
                  </div>
                </div>
                <PortfolioChart {points} {mode} {style} currency={cur} height={chartH} />
              </div>
            </section>
      {:else if id === 'fire'}<FireProgress result={r} />
      {:else if id === 'comp'}<section class="card comp"><Composition result={r} /></section>
      {:else if id === 'positions'}
            <section class="card pos" data-tour="positions">
              <div class="card-h"><h2>{t("Posizioni")}</h2><span class="hint num">{t('{n} posizioni', { n: r.positions.length })}</span></div>
              {#if !r.positions.length}
                <div class="card-b muted">{t("Nessuna posizione aperta.")}</div>
              {:else}
                <div class="tbl-wrap"><table class="tbl" use:mtable>
                  <thead><tr><th>{t("Strumento")}</th><th class="n">{t("Quantità")}</th><th class="n">{t("Prezzo medio")}</th><th class="n">{t("Prezzo")}</th><th class="n">{t("Oggi")}</th><th class="n">{t("Valore")}</th><th class="n">{t("Guadagno")}</th><th class="n" title={t('Sul valore dei titoli, liquidità esclusa')}>{t("Peso")}</th><th><span class="sr">{t("Ultimi 60 giorni")}</span></th></tr></thead>
                  <tbody>
                    {#each r.positions as p (p.key)}
                      {@const ex = p.symbol ? exchangeOfSymbol(p.symbol) : null}
                      <tr class="click" onclick={() => app.go({ name: 'asset', key: p.key })} onkeydown={(e) => e.key === 'Enter' && app.go({ name: 'asset', key: p.key })} tabindex="0">
                        <td>
                          <span class="nm">{p.name}</span>
                          <span class="sub">{p.symbol || t('senza simbolo')}{ex ? ` · ${t(ex.short)}` : ''}{#if STATE[p.priceState]}<span class="tag st {STATE[p.priceState][0]}">{t(STATE[p.priceState][1])}</span>{/if}</span>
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
      {:else if id === 'breakdown'}<section class="card comp"><div class="card-h"><h2>{t("Dettaglio del risultato")}</h2></div><div class="card-b"><Breakdown result={r} /></div></section>
      {:else if id === 'returns'}<section class="card"><Returns result={r} /></section>
      {:else if id === 'taxbag'}{#if hasTax}<TaxBag result={r} />{/if}
      {/if}
    {/snippet}

    {#if editing}
      {@const l = layouts[editTab]}
      <section class="card editor">
        <div class="card-h"><h2>{t("Disposizione delle schede")}</h2>
          <div class="eh">
            {#if editTab === 'summary'}
              <div class="seg" role="group" aria-label={t("Altezza del grafico")}>{#each [['s', tk('Grafico basso')], ['m', tk('Medio')], ['l', tk('Alto')]] as [k, lb]}<button aria-pressed={(l.chartHeight || 'm') === k} onclick={() => saveLayout('summary', { ...l, chartHeight: k as 's' | 'm' | 'l' })}>{t(lb)}</button>{/each}</div>
            {/if}
            <button class="btn sm ghost" onclick={() => app.saveSetting(layoutKey(editTab), '')}>{t("Ripristina")}</button>
            <button class="btn sm primary" onclick={() => (editing = false)}>{t("Fatto")}</button>
          </div>
        </div>
        <div class="card-b">
          <ul class="wl">
            {#each l.widgets as w, i (w.id)}
              <li class:off={w.hidden}>
                <div class="mv">
                  <button class="icon-btn" aria-label={t("Sposta su")} disabled={i === 0} onclick={() => saveLayout(editTab, move(l, w.id, -1))}><Icon name="up" size={14} /></button>
                  <button class="icon-btn" aria-label={t("Sposta giù")} disabled={i === l.widgets.length - 1} onclick={() => saveLayout(editTab, move(l, w.id, 1))}><Icon name="down" size={14} /></button>
                </div>
                <b>{t(NAMES[w.id])}</b>
                <div class="seg" role="group" aria-label={t("Posizione")}>
                  {#each [['left', tk('Sinistra')], ['full', tk('Tutta larghezza')], ['right', tk('Destra')]] as [k, lb]}<button aria-pressed={w.slot === k} disabled={w.hidden} onclick={() => setSlot(w.id, k as Slot)}>{t(lb)}</button>{/each}
                </div>
                <button class="btn sm" class:ghost={!w.hidden} onclick={() => toggle(w.id)}><Icon name={w.hidden ? 'eyeoff' : 'eye'} size={14} />{w.hidden ? t("Nascosta") : t("Visibile")}</button>
              </li>
            {/each}
          </ul>
                  </div>
      </section>
    {/if}

    {#if otab === 'summary' || otab === 'returns'}
      {@const tab = otab}
      {@const l = layouts[tab]}
      {@const ratio = dragRatio != null && editing ? dragRatio : l.ratio}
      {#each bands(tab === 'returns' && !hasTax ? { ...l, widgets: l.widgets.map((w) => (w.id === 'taxbag' ? { ...w, hidden: true } : w)) } : l) as b}
        {#if b.full}
          <div class="full">{@render widget(b.full)}</div>
        {:else if b.left.length && b.right.length}
          <div class="cols" class:editing style:--l="{ratio}fr" style:--r="{1 - ratio}fr">
            <div class="col">{#each b.left as id (id)}{@render widget(id)}{/each}</div>
            {#if editing}<div class="split" role="separator" aria-orientation="vertical" aria-label={t("Larghezza delle colonne")} onpointerdown={(e) => startDrag(e, tab)}><span></span></div>{/if}
            <div class="col">{#each b.right as id (id)}{@render widget(id)}{/each}</div>
          </div>
        {:else}
          <div class="col">{#each [...b.left, ...b.right] as id (id)}{@render widget(id)}{/each}</div>
        {/if}
      {/each}
    {:else}
      <Benchmarks result={r} />
    {/if}
  </div>
{/if}

<Invest bind:open={investOpen} />

<style>
  .row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
  .stack { display: grid; gap: 18px; }
  .stack > * { min-width: 0; }
  .otabs { justify-self: start; }
  .ov { container-type: inline-size; }
  .cols { display: grid; gap: 18px; align-items: start; }
  .col { display: grid; gap: 18px; min-width: 0; }
  .col > * { min-width: 0; }
  .full { min-width: 0; display: grid; }
  @container (min-width: 900px) {
    .cols { grid-template-columns: minmax(0, var(--l)) minmax(0, var(--r)); }
    .cols.editing { grid-template-columns: minmax(0, var(--l)) 10px minmax(0, var(--r)); column-gap: 4px; }
  }
  .split { display: none; }
  @container (min-width: 900px) {
    .split { display: grid; place-items: center; cursor: col-resize; align-self: stretch; touch-action: none; border-radius: 6px; }
    .split span { width: 4px; height: 56px; border-radius: 99px; background: var(--line-2); }
    .split:hover span, .split:active span { background: var(--accent); }
  }
  .editor { border-color: var(--accent); }
  .eh { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .wl { list-style: none; margin: 0 0 10px; padding: 0; display: grid; }
  .wl li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; gap: 12px; align-items: center; padding: 8px 0; border-bottom: 1px solid var(--line); }
  .wl li.off b { color: var(--text-3); }
  .wl b { font-weight: 500; font-size: 13.5px; }
  .mv { display: flex; gap: 2px; }
  .mv .icon-btn { width: 28px; height: 28px; }
  @media screen and (max-width: 760px) { .wl li { grid-template-columns: auto minmax(0, 1fr); } .wl li .seg, .wl li > .btn { grid-column: 1 / -1; } }
  .pos { container-type: inline-size; }
  .pos .nm { display: block; max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pos .sub { white-space: nowrap; }
  @container (max-width: 960px) { .pos .spark, .pos th:last-child { display: none; } .pos th, .pos td { padding-inline: 10px; } }
  .comp { container-type: inline-size; }
  .hero { display: grid; }
  .full, .col { container-type: inline-size; }
  .figs { padding: 20px; display: grid; gap: 20px; align-content: start; }
  .big { font-size: 32px; font-weight: 600; letter-spacing: -0.02em; line-height: 40px; margin: 2px 0; }
  .lead p { font-weight: 500; } .lead p span { font-weight: 400; }
  dl { margin: 0; display: grid; }
  dl > div { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; padding: 9px 0; border-top: 1px solid var(--line); }
  dt { display: flex; align-items: center; gap: 8px; color: var(--text-2); white-space: nowrap; }
  dt i { width: 12px; height: 8px; border-radius: 2px; background: color-mix(in oklab, var(--gain-line) 45%, transparent); }
  dt i.neg { background: color-mix(in oklab, var(--loss-line) 45%, transparent); }
  dt i.dash { height: 0; border-top: 2px dashed var(--invested); background: none; border-radius: 0; }
  dd { margin: 0; text-align: right; font-weight: 500; } dd span { display: block; font-size: 12.5px; font-weight: 400; }
  .plot { padding: 16px 12px 8px 16px; min-width: 0; border-top: 1px solid var(--line); }
  .controls { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; }
  .controls .grow { flex: 1; }
  .seg.icons button { padding: 0 8px; display: grid; place-items: center; }
  .nm { font-weight: 600; }
  .spark { width: 110px; }
  .st { margin-left: 8px; }
  .empty { padding: 56px 24px; display: grid; gap: 12px; justify-items: center; text-align: center; }
  .empty p { max-width: 52ch; }
  .ico { color: var(--accent-2); }
  .warnt { color: var(--warn) !important; }
  @media screen and (max-width: 420px) { .big { font-size: 28px; } .figs { padding: 16px; } .plot { padding: 12px 4px 4px 12px; } }
  @container (min-width: 720px) { .hero { grid-template-columns: minmax(264px, 308px) minmax(0, 1fr); } .figs { border-right: 1px solid var(--line); } .plot { border-top: 0; } }
</style>
