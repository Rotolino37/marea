<script lang="ts">
  import { markets } from '../stores/markets.svelte';
  import { mtable } from '../ui/mtable';
  import Star from '../ui/Star.svelte';
  import { t, tk } from '../i18n/index.svelte';
  import { app } from '../stores/app.svelte';
  import { calendarReturns, periodReturns, splitFactor, valueAt, fxSymbol } from '../core/engine';
  import { dateIt, dateTimeIt, money, num, pct, qty, tone } from '../core/format';
  import { exchangeOfSymbol, sessionState } from '../core/markets';
  import { KIND_LABEL, type Candle } from '../core/types';
  import { getCandles, intervalsFor, INTERVAL_LABEL, PERIODS, resolveInterval, type Interval, type Period } from '../market/service';
  import { pageUrl } from '../market/borsaitaliana';
  import Icon from '../ui/Icon.svelte';
  import PriceChart, { type ChartType, type Overlay } from '../ui/PriceChart.svelte';
  import { openExternal } from '../ui/external';

  let { key }: { key: string } = $props();

  const pos = $derived(app.result.positions.find((p) => p.key === key) || app.result.closed.find((p) => p.key === key) || null);
  const inst = $derived(pos?.inst || null);
  const sym = $derived(inst?.symbol || null);
  const q = $derived(sym ? app.quotes[sym] : undefined);
  const ex = $derived(sym ? exchangeOfSymbol(sym) : null);
  const session = $derived.by(() => { void app.clock; return sessionState(ex, new Date(app.clock)); });
  const tradeCur = $derived(inst ? app.currencyOf(inst) : 'EUR');
  const fundCur = $derived(inst?.fund_currency || q?.fundCurrency || null);

  let period = $state<Period>('1A');
  let interval = $state<Interval>('auto');
  let type = $state<ChartType>('area');
  let viewCur = $state<string>('');
  const curOptions = $derived([...new Set([tradeCur, fundCur && fundCur !== tradeCur ? fundCur : tradeCur === 'EUR' ? 'USD' : 'EUR'])]);
  const shownCur = $derived(viewCur && curOptions.includes(viewCur) ? viewCur : tradeCur);

  let candles = $state<Candle[]>([]);
  let loading = $state(false);
  let error = $state<string | null>(null);
  $effect(() => {
    const s = sym, p = period, i = interval;
    if (!s) return;
    loading = true; error = null;
    getCandles(s, p, i).then((c) => { candles = c; }).catch((e) => { error = (e as Error).message; candles = []; }).finally(() => { loading = false; });
  });

  const fx = (t: number | null, from: string, to: string): number => {
    if (from === to) return 1;
    const s = fxSymbol('USD');
    const rate = (t == null ? null : valueAt(app.history[s], new Date(t).toISOString().slice(0, 10))) ?? app.quotes[s]?.price ?? 1.1;
    if (from === 'EUR' && to === 'USD') return rate;
    if (from === 'USD' && to === 'EUR') return 1 / rate;
    return 1;
  };
  const shown = $derived(shownCur === tradeCur ? candles : candles.map((c) => { const k = fx(c.t, tradeCur, shownCur); return { ...c, o: c.o * k, h: c.h * k, l: c.l * k, c: c.c * k }; }));
  const toShown = (eur: number, t: number | null = null) => eur * fx(t, 'EUR', shownCur);
  const avgShown = $derived(pos && pos.qty > 0 ? toShown(pos.avg) : null);
  const markers = $derived((pos?.trades || []).map((t) => ({ t: Date.parse(t.date), side: t.kind as 'buy' | 'sell', price: toShown(Math.abs(t.amount) / ((t.quantity || 1) * splitFactor(app.splits[sym ?? ''], t.date)), Date.parse(t.date)), qty: t.quantity || 0 })));
  const intraday = $derived(['5m', '15m', '1h'].includes(resolveInterval(period, interval)));

  function sma(n: number): [string, number][] {
    const out: [string, number][] = [];
    let sum = 0;
    hist.forEach(([d, v], i) => { sum += v; if (i >= n) sum -= hist[i - n][1]; if (i >= n - 1) out.push([d, (sum / n) * fx(Date.parse(d), tradeCur, shownCur)]); });
    return out;
  }
  const averages = $derived(app.settings.chart_sma !== '0');
  const overlays = $derived.by<Overlay[]>(() => (averages && resolveInterval(period, interval) === '1d' ? [{ label: t('Media 50'), color: '--c3', points: sma(50) }, { label: t('Media 200'), color: '--c4', points: sma(200) }] : []));

  const priceLocal = $derived(q?.price ?? (sym ? app.history[sym]?.at(-1)?.[1] : null) ?? null);
  const change = $derived(q?.price != null && q.prevClose ? q.price - q.prevClose : null);
  const changePct = $derived(change != null && q?.prevClose ? (change / q.prevClose) * 100 : null);
  const hist = $derived(sym ? app.history[sym] || [] : []);
  const pr = $derived(periodReturns(hist));
  const cal = $derived(calendarReturns(hist).slice(0, 8));
  const calMax = $derived(Math.max(1, ...cal.map((c) => Math.abs(c.value))));
  const SRC: Record<string, string> = { borsaitaliana: 'Borsa Italiana', yahoo: 'Yahoo Finance', cache: tk('Ultimo prezzo salvato'), manual: tk('Prezzo manuale'), demo: tk('Dati simulati') };
  const CT: [ChartType, string, string][] = [['area', tk('Area'), 'area'], ['line', tk('Linea'), 'line'], ['candle', tk('Candele'), 'candle'], ['bars', tk('Barre'), 'bars']];
  const invested = $derived(pos ? pos.trades.reduce((s, t) => s - t.amount, 0) : 0);
</script>

<a class="back" href="#/"><Icon name="back" size={16} />{t("Panoramica")}</a>

{#if !pos}
  <div class="card pad"><h1>{t("Titolo non trovato")}</h1><p class="muted">{t("Potrebbe essere stato rimosso o ricollegato a un altro simbolo.")}</p></div>
{:else}
  <header class="head">
    <div class="title">
      <h1 class="h1s">{pos.name}{#if sym}<Star item={{ symbol: sym, name: pos.name, kind: /azion|equity|stock/i.test(inst?.type || '') ? 'stock' : 'fund' }} size={18} />{/if}</h1>
      <div class="chips">
        {#if sym}<span class="tag num">{sym}</span>{/if}
        {#if ex}<span class="tag">{t(ex.name)}</span>{/if}
        {#if inst?.isin}<span class="tag num">{inst.isin}</span>{/if}
        {#if inst?.type}<span class="tag">{inst.type}</span>{/if}
        {#if !inst}<a class="tag warn" href="#/instruments">{t("Da collegare a una borsa")}</a>{/if}
        {#if sym}<button class="btn sm" onclick={() => markets.openSheet(sym!, pos!.name, /azion|equity|stock/i.test(inst?.type || '') ? 'stock' : 'fund')}><Icon name="info" size={14} />{t("Fondamentali")}</button>{/if}
      </div>
    </div>
    <div class="quote">
      <div class="px num">{money(priceLocal, tradeCur)}</div>
      {#if change != null}<div class="chg num {tone(change)}">{money(change, tradeCur, 2, true)} · {pct(changePct)}</div>{/if}
      <div class="state"><span class="dot {session.state}"></span>{session.label}{#if q?.time}{' · '}{t('ultimo scambio {x}', { x: dateTimeIt(q.time) })}{/if}</div>
      {#if q}<div class="src">{t('Fonte: {x}', { x: t(SRC[q.source] || q.source) })}{q.phase ? ` · ${t('fase {x}', { x: q.phase })}` : ''}</div>{/if}
    </div>
  </header>

  <div class="layout">
    <section class="card chart-card">
      <div class="toolbar">
        <div class="seg" role="group" aria-label={t("Tipo di grafico")}>
          {#each CT as [k, l, ic]}<button aria-pressed={type === k} onclick={() => (type = k)} title={t(l)}><span class="ib"><Icon name={ic} size={15} />{t(l)}</span></button>{/each}
        </div>
        <div class="seg periods" role="group" aria-label={t("Periodo")}>
          {#each PERIODS as p}<button aria-pressed={period === p} onclick={() => { period = p; if (!intervalsFor(p).includes(interval)) interval = 'auto'; }}>{t(p)}</button>{/each}
        </div>
        <label class="sr" for="iv">{t("Intervallo")}</label>
        <select id="iv" bind:value={interval}>{#each intervalsFor(period) as i}<option value={i}>{i === 'auto' ? t('Auto ({x})', { x: t(INTERVAL_LABEL[resolveInterval(period, 'auto')]) }) : t(INTERVAL_LABEL[i])}</option>{/each}</select>
        <button class="btn sm ghost" aria-pressed={averages} onclick={() => app.saveSetting('chart_sma', averages ? '0' : '1')}>{t('Medie')}</button>
        {#if curOptions.length > 1}
          <div class="seg" role="group" aria-label={t("Valuta del grafico")}>
            {#each curOptions as c}<button aria-pressed={shownCur === c} onclick={() => (viewCur = c)}>{c}</button>{/each}
          </div>
        {/if}
      </div>
      {#if error}
        <div class="msg"><Icon name="alert" />{t('Grafico non disponibile: {e}', { e: error })}</div>
      {:else}
        <div class:dim={loading}><PriceChart candles={shown} {type} currency={shownCur} {intraday} avg={avgShown} {markers} {overlays} height={460} /></div>
      {/if}
      <p class="note">
        {#if shownCur !== tradeCur}{t('Prezzi convertiti da {a} a {b} al cambio di ogni giorno.', { a: tradeCur, b: shownCur })} {/if}
        {#if fundCur && fundCur !== tradeCur}{t('Il fondo è denominato in {f} ma lo compri in {c}: il prezzo in {c} include l’andamento del cambio.', { f: fundCur, c: tradeCur })} {/if}
      </p>
    </section>

    <aside class="side">
      <section class="card">
        <div class="card-h"><h2>{t("La tua posizione")}</h2></div>
        <div class="card-b kv">
          <div><span>{t("Quantità")}</span><b class="num">{qty(pos.qty)}</b></div>
          <div><span>{t("Prezzo medio di carico")}</span><b class="num">{money(app.disp(pos.avg), app.displayCurrency)}</b></div>
          <div><span>{t("Valore")}</span><b class="num">{money(app.disp(pos.value), app.displayCurrency)}</b></div>
          <div><span>{t("Guadagno")}</span><b class="num {tone(pos.gain)}">{money(app.disp(pos.gain), app.displayCurrency, 2, true)} ({pct(pos.gainPct)})</b></div>
          {#if pos.dayPct != null}<div><span>{t("Oggi")}</span><b class="num {tone(pos.dayChange)}">{money(app.disp(pos.dayChange), app.displayCurrency, 2, true)}</b></div>{/if}
          <div><span>{t("Peso nel portafoglio")}</span><b class="num">{num(pos.weight, 1)}%</b></div>
          {#if Math.abs(pos.realized) > 0.005}<div><span>{t("Già realizzato")}</span><b class="num {tone(pos.realized)}">{money(app.disp(pos.realized), app.displayCurrency, 2, true)}</b></div>{/if}
          <div><span>{t("Investito netto")}</span><b class="num">{money(app.disp(invested), app.displayCurrency)}</b></div>
          <div><span>{t("Primo acquisto")}</span><b class="num">{dateIt(pos.first)}</b></div>
        </div>
      </section>
      <section class="card">
        <div class="card-h"><h2>{t("Dettagli")}</h2></div>
        <div class="card-b kv">
          {#if inst?.isin}<div><span>{t("ISIN")}</span><b class="num">{inst.isin}</b></div>{/if}
          {#if sym}<div><span>{t("Simbolo")}</span><b class="num">{sym}</b></div>{/if}
          <div><span>{t("Borsa")}</span><b>{ex ? t(ex.name) : q?.exchange || '–'}</b></div>
          <div><span>{t("Valuta di quotazione")}</span><b>{tradeCur}</b></div>
          <div><span>{t("Valuta del fondo")}</span><b>{fundCur || t('non indicata')}</b></div>
          {#if ex}<div><span>{t("Orari")}</span><b class="num">{ex.open}–{ex.close}</b></div>{/if}
          <div><span>{t("Nel tuo estratto conto")}</span><b class="wrap">{pos.aliases.join(', ')}</b></div>
        </div>
        {#if inst?.isin && sym?.endsWith('.MI')}
          <div class="card-b links"><button class="btn sm" onclick={() => openExternal(pageUrl(inst!.isin!))}><Icon name="external" size={14} />{t("Scheda su Borsa Italiana")}</button></div>
        {/if}
      </section>
    </aside>
  </div>

  {#if hist.length > 30}
    <div class="grid2">
      <section class="card">
        <div class="card-h"><h2>{t("Rendimenti")}</h2><span class="hint">{t('Prezzo in {c}, chiusure giornaliere', { c: tradeCur })}</span></div>
        <div class="card-b rets">
          {#each pr as r}<div><span>{t(r.label)}</span><b class="num {tone(r.value)}">{r.value == null ? '–' : pct(r.value)}</b></div>{/each}
        </div>
      </section>
      <section class="card">
        <div class="card-h"><h2>{t("Per anno solare")}</h2></div>
        <div class="card-b years">
          {#each cal as c}
            <div class="yr"><span class="num">{c.year}</span><div class="track"><i class={c.value >= 0 ? 'p' : 'n'} style="width:{(Math.abs(c.value) / calMax) * 50}%"></i></div><b class="num {tone(c.value)}">{pct(c.value, 1)}</b></div>
          {/each}
        </div>
      </section>
    </div>
  {/if}

  <section class="card">
    <div class="card-h"><h2>{t("Le tue operazioni")}</h2><span class="hint">{t('{n} operazioni', { n: pos.trades.length })}</span></div>
    <div class="tbl-wrap"><table class="tbl" use:mtable>
      <thead><tr><th>{t("Data")}</th><th>{t("Tipo")}</th><th class="n">{t("Quantità")}</th><th class="n">{t("Prezzo")}</th><th class="n">{t("Importo")}</th></tr></thead>
      <tbody>
        {#each pos.trades.slice().reverse() as tx}
          <tr><td class="num">{dateIt(tx.date)}</td><td><span class="tag {tx.kind === 'buy' ? 'acc' : ''}">{t(KIND_LABEL[tx.kind])}</span></td><td class="n num">{qty(tx.quantity)}</td><td class="n num">{money(Math.abs(tx.amount) / (tx.quantity || 1), tx.currency)}</td><td class="n num {tone(tx.amount)}">{money(tx.amount, tx.currency, 2, true)}</td></tr>
        {/each}
      </tbody>
    </table></div>
  </section>
{/if}

<style>
  .back { display: inline-flex; align-items: center; gap: 6px; color: var(--text-2); text-decoration: none; font-size: 13.5px; font-weight: 500; margin-bottom: 14px; padding: 4px 8px 4px 4px; border-radius: 7px; }
  .back:hover { background: var(--surface-2); color: var(--text); }
  .pad { padding: 28px; display: grid; gap: 8px; }
  .head { display: flex; justify-content: space-between; gap: 24px; align-items: flex-start; margin-bottom: 18px; flex-wrap: wrap; }
  .title { min-width: 0; max-width: 640px; }
  .title h1 { font-size: 26px; }
  .chips { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 10px; }
  .chips a { text-decoration: none; }
  .quote { text-align: right; display: grid; gap: 3px; justify-items: end; }
  .px { font-size: 36px; font-weight: 600; letter-spacing: -0.03em; line-height: 1.1; }
  .chg { font-size: 15px; font-weight: 600; }
  .state { display: inline-flex; align-items: center; gap: 7px; font-size: 12.5px; color: var(--text-2); margin-top: 4px; }
  .src { font-size: 12px; color: var(--text-3); }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--text-3); }
  .dot.open { background: var(--gain-line); } .dot.pre { background: var(--warn); }
  .layout { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 18px; align-items: start; margin-bottom: 18px; }
  .chart-card { padding: 14px 14px 10px; }
  .toolbar { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-bottom: 10px; }
  .toolbar select { min-height: 34px; font-size: 13px; }
  .ib { display: inline-flex; align-items: center; gap: 6px; }
  .periods button { padding: 0 8px; }
  .dim { opacity: 0.55; transition: opacity 0.2s; }
  .msg { height: 300px; display: flex; gap: 8px; align-items: center; justify-content: center; color: var(--text-2); }
  .note { font-size: 12px; color: var(--text-3); padding: 8px 6px 2px; }
  .side { display: grid; gap: 18px; }
  .kv > div { display: flex; justify-content: space-between; gap: 12px; padding: 7px 0; border-bottom: 1px solid var(--line); font-size: 13px; }
  .kv > div:last-child { border-bottom: 0; }
  .kv span { color: var(--text-2); }
  .kv b { font-weight: 500; text-align: right; }
  .kv .wrap { font-weight: 500; font-size: 12px; color: var(--text-2); max-width: 170px; }
  .links { padding-top: 0; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-bottom: 18px; align-items: start; }
  .rets { display: grid; grid-template-columns: repeat(4, 1fr); gap: 1px; background: var(--line); padding: 0; margin: 16px 20px 20px; border: 1px solid var(--line); border-radius: var(--r); overflow: hidden; }
  .rets > div { background: var(--surface); padding: 12px; display: grid; gap: 4px; }
  .rets span { font-size: 12px; color: var(--text-3); }
  .rets b { font-size: 16px; font-weight: 600; }
  .years { display: grid; gap: 8px; }
  .yr { display: grid; grid-template-columns: 44px 1fr 64px; align-items: center; gap: 10px; font-size: 13px; }
  .yr b { text-align: right; font-weight: 600; }
  .track { height: 10px; position: relative; background: linear-gradient(90deg, transparent calc(50% - 0.5px), var(--line-2) 0 calc(50% + 0.5px), transparent 0); }
  .track i { position: absolute; top: 0; height: 100%; border-radius: 3px; }
  .track i.p { left: 50%; background: var(--gain-line); } .track i.n { right: 50%; background: var(--loss-line); }
  @media (max-width: 1100px) { .layout { grid-template-columns: 1fr; } .side { grid-template-columns: 1fr 1fr; } .grid2 { grid-template-columns: 1fr; } }
  @media screen and (max-width: 760px) { .side { grid-template-columns: minmax(0, 1fr); } .layout { grid-template-columns: minmax(0, 1fr); } .rets { grid-template-columns: repeat(2, 1fr); margin: 12px 14px 14px; } .head > * { min-width: 0; } .head { gap: 12px; } .quote { text-align: left; justify-items: start; } .px { font-size: 30px; } .state { justify-content: flex-start; } }
  .h1s { display: flex; align-items: center; gap: 6px; }
</style>
