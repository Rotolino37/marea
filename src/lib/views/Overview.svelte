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
  import { bands, move, parseLayout, type Layout, type Slot } from '../core/layout';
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
  const DEFAULTS: Record<'summary' | 'returns', Layout> = {
    summary: { ratio: 0.51, chartHeight: 'm', widgets: [{ id: 'chart', slot: 'left' }, { id: 'fire', slot: 'left' }, { id: 'comp', slot: 'left' }, { id: 'positions', slot: 'right' }, { id: 'breakdown', slot: 'right' }] },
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
  const chartH = $derived(({ s: 250, m: 330, l: 440 } as const)[layouts.summary.chartHeight || 'm']);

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

    <div class="tabsrow">
    <div class="otabs seg" role="group" aria-label={t("Vista")}>
      <button aria-pressed={otab === 'summary'} onclick={() => setTab('summary')}>{t("Riepilogo")}</button>
      <button aria-pressed={otab === 'returns'} onclick={() => setTab('returns')}>{t("Rendimenti, costi e tasse")}</button>
      <button aria-pressed={otab === 'compare'} onclick={() => setTab('compare')}>{t("Confronto con gli indici")}</button>
    </div>
    {#if otab !== 'compare'}<button class="btn sm ghost" aria-pressed={editing} onclick={() => (editing = !editing)}><Icon name="layout" size={15} />{t("Personalizza")}</button>{/if}
    </div>

    {#snippet widget(id: string)}
      {#if id === 'chart'}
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
              <PortfolioChart {points} {mode} {style} currency={cur} height={chartH} />
              <div class="legend">
                <div><span class="sw" style="background:var(--accent)"></span><span class="lbl">{t("Valore attuale")}</span><b class="num">{money(D(r.value), cur)}</b></div>
                <div><span class="sw dash"></span><span class="lbl">{t("Totale versato")}</span><b class="num">{money(D(r.invested), cur)}</b></div>
                <div><span class="sw" style="background:{r.gain < 0 ? 'var(--loss-line)' : 'var(--gain-line)'}"></span><span class="lbl">{t("Guadagno lordo")}</span><b class="num {tone(r.gain)}">{money(D(r.gain), cur, 2, true)} <small>{pct(r.gainPct)}</small></b></div>
                <div><span class="sw ring"></span><span class="lbl">{t("Netto stimato")}</span><b class="num {tone(r.net)}">{money(D(r.net), cur, 2, true)}</b><span class="faint small">{t('dopo {x} di imposta al {r}', { x: money(D(r.taxEstimate), cur, 0), r: pct(r.taxRate, 0, false) })}</span></div>
              </div>
            </section>
      {:else if id === 'fire'}<FireProgress result={r} />
      {:else if id === 'comp'}<section class="card comp"><Composition result={r} /></section>
      {:else if id === 'positions'}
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
          <p class="hint">{t("Trascina il divisore fra le colonne per cambiarne la larghezza. Sugli schermi stretti le schede si dispongono in una sola colonna.")}</p>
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
  .page { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; margin-bottom: 20px; flex-wrap: wrap; }
  .page p { margin-top: 4px; font-size: 13.5px; }
  .row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
  .stack { display: grid; gap: 18px; }
  .stack > * { min-width: 0; }
  .otabs { justify-self: start; }
  .ov { container-type: inline-size; }
  .cols { display: grid; gap: 18px; align-items: start; }
  .col { display: grid; gap: 18px; min-width: 0; }
  .col > * { min-width: 0; }
  .full { min-width: 0; display: grid; }
  @container (min-width: 1100px) {
    .cols { grid-template-columns: minmax(0, var(--l)) minmax(0, var(--r)); }
    .cols.editing { grid-template-columns: minmax(0, var(--l)) 10px minmax(0, var(--r)); column-gap: 4px; }
  }
  .split { display: none; }
  @container (min-width: 1100px) {
    .split { display: grid; place-items: center; cursor: col-resize; align-self: stretch; touch-action: none; border-radius: 6px; }
    .split span { width: 4px; height: 56px; border-radius: 99px; background: var(--line-2); }
    .split:hover span, .split:active span { background: var(--accent); }
  }
  .tabsrow { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
  .tabsrow .btn[aria-pressed='true'] { background: var(--accent-soft); color: var(--accent-2); }
  .editor { border-color: var(--accent); }
  .eh { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .wl { list-style: none; margin: 0 0 10px; padding: 0; display: grid; }
  .wl li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; gap: 12px; align-items: center; padding: 8px 0; border-bottom: 1px solid var(--line); }
  .wl li.off b { color: var(--text-3); }
  .wl b { font-weight: 580; font-size: 13.5px; }
  .mv { display: flex; gap: 2px; }
  .mv .icon-btn { width: 28px; height: 28px; }
  @media screen and (max-width: 760px) { .wl li { grid-template-columns: auto minmax(0, 1fr); } .wl li .seg, .wl li > .btn { grid-column: 1 / -1; } }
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
