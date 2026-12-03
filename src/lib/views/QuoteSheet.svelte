<script lang="ts">
  import { app } from '../stores/app.svelte';
  import { markets, ratingOf } from '../stores/markets.svelte';
  import { fetchDetail, type Detail } from '../market/detail';
  import { chart } from '../market/yahoo';
  import { demoDaily, demoIntraday } from '../market/demo';
  import { isLive, isTauri } from '../platform';
  import { bigMoney, money, num, pct, tone } from '../core/format';
  import { i18n, t, tk } from '../i18n/index.svelte';
  import type { Candle } from '../core/types';
  import Dialog from '../ui/Dialog.svelte';
  import PriceChart from '../ui/PriceChart.svelte';
  import Rating from '../ui/Rating.svelte';
  import Star from '../ui/Star.svelte';
  import Icon from '../ui/Icon.svelte';
  import { translator } from '../translate/index.svelte';

  let open = $state(false);
  $effect(() => { open = !!markets.sheet; });
  $effect(() => { if (!open && markets.sheet) markets.sheet = null; });

  const sym = $derived(markets.sheet?.symbol || '');
  let d = $state<Detail | null>(null);
  let err = $state('');
  let busy = $state(false);
  let range = $state<string>('1y');
  let candles = $state<Candle[]>([]);
  let chartErr = $state('');
  let more = $state(false);
  let summaryTr = $state<string | null>(null);
  let trBusy = $state(false);
  $effect(() => { void sym; summaryTr = null; });
  async function translateSummary() {
    if (!d?.profile.summary) return;
    trBusy = true;
    try { summaryTr = (await translator.translate([d.profile.summary], 'en'))[0]; }
    catch (e) { app.toast(t((e as Error).message || String(e)), 'bad'); }
    finally { trBusy = false; }
  }

  const RANGES: [string, string, string, number][] = [
    ['1d', '5m', tk('1G'), 1], ['5d', '30m', tk('5G'), 5], ['1mo', '1d', '1M', 22], ['6mo', '1d', '6M', 126],
    ['ytd', '1d', 'YTD', 0], ['1y', '1d', tk('1A'), 252], ['5y', '1wk', tk('5A'), 1260], ['max', '1mo', 'MAX', 99999],
  ];

  $effect(() => {
    const s = sym;
    if (!s) return;
    d = null; err = ''; more = false; busy = true;
    fetchDetail(s, { name: markets.sheet?.name, kind: markets.sheet?.kind })
      .then((x) => { if (sym === s) d = x; })
      .catch((e) => { if (sym === s) err = t(String((e as Error)?.message || e)); })
      .finally(() => { if (sym === s) busy = false; });
  });

  $effect(() => {
    const s = sym, r = range;
    if (!s) return;
    chartErr = '';
    const def = RANGES.find((x) => x[0] === r)!;
    if (!isLive()) {
      const all = demoDaily(s);
      if (r === '1d' || r === '5d') candles = demoIntraday(s, r === '1d' ? 1 : 5, r === '1d' ? 5 : 30);
      else if (r === 'ytd') { const y0 = Date.UTC(new Date().getUTCFullYear(), 0, 1); candles = all.filter((c) => c.t >= y0); }
      else candles = all.slice(-def[3]);
      return;
    }
    chart(s, def[0], def[1]).then((c) => { if (sym === s && range === r) candles = c.candles; }).catch((e) => { if (sym === s) { candles = []; chartErr = t(String((e as Error)?.message || e)); } });
  });

  const intraday = $derived(range === '1d' || range === '5d');
  const perf = $derived(candles.length > 1 ? (candles[candles.length - 1].c / candles[0].c - 1) * 100 : null);
  const cur = $derived(d?.currency || 'USD');
  const isFund = $derived(d?.type === 'ETF' || d?.type === 'MUTUALFUND');
  const isStock = $derived(d?.type === 'EQUITY');
  const kindLabel = $derived(({ EQUITY: tk('Azione'), ETF: tk('ETF'), MUTUALFUND: tk('Fondo'), FUTURE: tk('Future'), INDEX: tk('Indice'), CURRENCY: tk('Valuta'), CRYPTOCURRENCY: tk('Cripto') } as Record<string, string>)[d?.type || ''] || '');
  const kind = $derived<'stock' | 'commodity' | 'fund'>(markets.sheet?.kind || (d?.type === 'FUTURE' ? 'commodity' : isFund ? 'fund' : 'stock'));

  const dfmt = (ms: number | null) => (ms ? new Intl.DateTimeFormat(i18n.locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(ms)) : '–');
  const ratio = (v: number | null, dd = 1) => (v == null ? '–' : num(v, dd));
  const fr = (v: number | null, dd = 1) => (v == null ? '–' : pct(v * 100, dd, false));
  const frs = (v: number | null, dd = 1) => (v == null ? '–' : pct(v * 100, dd));

  const pos52 = $derived(d?.price != null && d.stats.low52 != null && d.stats.high52 != null && d.stats.high52 > d.stats.low52 ? Math.min(1, Math.max(0, (d.price - d.stats.low52) / (d.stats.high52 - d.stats.low52))) : null);
  const trendTot = $derived(d?.analyst.trend ? Object.values(d.analyst.trend).reduce((a, b) => a + b, 0) : 0);
  const tgt = $derived.by(() => {
    const a = d?.analyst, p = d?.price;
    if (!a?.low || !a?.high || !a.target || p == null) return null;
    const lo = Math.min(a.low, p), hi = Math.max(a.high, p), w = hi - lo || 1;
    return { lo, hi, p: (p - lo) / w, t: (a.target - lo) / w, l: (a.low - lo) / w, h: (a.high - lo) / w, up: (a.target / p - 1) * 100 };
  });
  const SECT: Record<string, string> = {
    technology: tk('Tecnologia'), financial_services: tk('Servizi finanziari'), healthcare: tk('Sanità'), consumer_cyclical: tk('Consumi ciclici'), industrials: tk('Industria'),
    communication_services: tk('Comunicazioni'), consumer_defensive: tk('Consumi di base'), energy: tk('Energia'), basic_materials: tk('Materiali'), utilities: tk('Utility'), realestate: tk('Immobiliare'),
  };
  const ACTION: Record<string, string> = { up: tk('alzato'), down: tk('abbassato'), main: tk('confermato'), init: tk('avviato'), reit: tk('ribadito') };

  type A = { symbol: string; op: 'above' | 'below'; price: number };
  const alerts = $derived.by<A[]>(() => { try { return (JSON.parse(app.settings.alerts || '[]') as A[]); } catch { return []; } });
  const mine = $derived(alerts.map((a, i) => ({ ...a, i })).filter((a) => a.symbol === sym));
  let aOp = $state<'above' | 'below'>('below');
  let aPrice = $state<number | null>(null);
  $effect(() => { if (d?.price != null && aPrice == null) aPrice = Math.round(d.price * (aOp === 'below' ? 0.95 : 1.05) * 100) / 100; });
  async function addAlert() {
    if (!aPrice) return;
    await app.saveSetting('alerts', JSON.stringify([...alerts, { symbol: sym, op: aOp, price: +aPrice }]));
    if (app.settings.alerts_on !== '1') await app.saveSetting('alerts_on', '1');
    if (!markets.quotes[sym] && !app.quotes[sym]) markets.loadQuotes([sym]);
    app.toast(t('Avviso salvato: ti avviso con una notifica quando succede.'), 'ok');
    aPrice = null;
  }
  const removeAlert = (i: number) => app.saveSetting('alerts', JSON.stringify(alerts.filter((_, k) => k !== i)));
</script>

<Dialog bind:open title={d?.name || markets.sheet?.name || sym} xl>
  {#if sym}
    <div class="sheet">
      <div class="top">
        <div class="id">
          <div class="tags"><b class="num">{sym}</b>{#if d?.exchange}<span>{d.exchange}</span>{/if}{#if kindLabel}<span>{t(kindLabel)}</span>{/if}{#if d}<span>{cur}</span>{/if}</div>
          {#if d?.price != null}
            <div class="px"><b class="num">{money(d.price, cur)}</b><span class="num {tone(d.change)}">{d.change != null ? (d.change > 0 ? '+' : '') + num(d.change, 2) : ''} ({pct(d.changePct)})</span></div>
          {:else if busy}<div class="px"><span class="sk w160"></span></div>{/if}
        </div>
        <Star item={{ symbol: sym, name: d?.name || markets.sheet?.name || sym, kind }} size={20} />
      </div>

      {#if err}<p class="err"><Icon name="alert" size={15} />{t('Dati non disponibili per {s}: {e}', { s: sym, e: err })}</p>{/if}

      <section class="blk">
        <div class="ch-h">
          <div class="seg" role="group" aria-label={t('Periodo')}>{#each RANGES as [r, , l]}<button aria-pressed={range === r} onclick={() => (range = r)}>{t(l)}</button>{/each}</div>
          {#if perf != null}<span class="num {tone(perf)}">{t('Nel periodo')} {pct(perf)}</span>{/if}
        </div>
        {#if candles.length > 1}<PriceChart {candles} currency={cur} {intraday} height={260} />
        {:else if chartErr}<p class="muted small">{t('Grafico non disponibile: {e}', { e: chartErr })}</p>
        {:else}<div class="sk chart"></div>{/if}
      </section>

      {#if d}
        <div class="cols">
          <section class="blk">
            <h3>{t('Statistiche chiave')}</h3>
            {#if pos52 != null}
              <div class="r52">
                <span class="label">{t('Intervallo 52 settimane')}</span>
                <div class="bar"><i style:left="{pos52 * 100}%"></i></div>
                <div class="ends num"><span>{num(d.stats.low52, 2)}</span><span>{num(d.stats.high52, 2)}</span></div>
              </div>
            {/if}
            <dl class="kv">
              {#if isFund}
                <dt>{t('Patrimonio del fondo')}</dt><dd class="num">{d.stats.totalAssets ? bigMoney(d.stats.totalAssets) + ' ' + cur : '–'}</dd>
                <dt>{t('Costo annuo (TER)')}</dt><dd class="num">{fr(d.stats.expenseRatio, 2)}</dd>
                <dt>{t('Rendimento distribuito')}</dt><dd class="num">{fr(d.stats.divYield, 2)}</dd>
                <dt>{t('Da inizio anno')}</dt><dd class="num {tone(d.stats.ytdReturn)}">{frs(d.stats.ytdReturn)}</dd>
                <dt>{t('Media annua 3 anni')}</dt><dd class="num {tone(d.stats.threeYear)}">{frs(d.stats.threeYear)}</dd>
                <dt>{t('Media annua 5 anni')}</dt><dd class="num {tone(d.stats.fiveYear)}">{frs(d.stats.fiveYear)}</dd>
                <dt>{t('Categoria')}</dt><dd>{d.stats.category || '–'}</dd>
                <dt>{t('Emittente')}</dt><dd>{d.stats.family || '–'}</dd>
                <dt>{t('Data di lancio')}</dt><dd>{dfmt(d.stats.inception)}</dd>
                <dt>{t('Beta (3 anni)')}</dt><dd class="num">{ratio(d.stats.beta, 2)}</dd>
              {:else if isStock}
                <dt>{t('Capitalizzazione')}</dt><dd class="num">{d.stats.marketCap ? bigMoney(d.stats.marketCap) + ' ' + cur : '–'}</dd>
                <dt>{t('Prezzo/utili')}</dt><dd class="num">{ratio(d.stats.pe)}{#if d.stats.forwardPe}<span class="muted">&nbsp;·&nbsp;{t('atteso')} {ratio(d.stats.forwardPe)}</span>{/if}</dd>
                <dt>{t('Utile per azione')}</dt><dd class="num">{d.stats.eps != null ? money(d.stats.eps, cur) : '–'}</dd>
                <dt>{t('Rendimento da dividendo')}</dt><dd class="num">{fr(d.stats.divYield, 2)}</dd>
                <dt>{t('Prezzo/valore contabile')}</dt><dd class="num">{ratio(d.stats.priceToBook)}</dd>
                <dt>{t('Margine di utile')}</dt><dd class="num">{fr(d.stats.profitMargin)}</dd>
                <dt>{t('Crescita dei ricavi (anno)')}</dt><dd class="num {tone(d.stats.revenueGrowth)}">{frs(d.stats.revenueGrowth)}</dd>
                <dt>{t('Rendimento del capitale (ROE)')}</dt><dd class="num">{fr(d.stats.roe)}</dd>
                <dt>{t('Debito/patrimonio')}</dt><dd class="num">{d.stats.debtToEquity != null ? num(d.stats.debtToEquity, 0) + '%' : '–'}</dd>
                <dt>{t('Beta')}</dt><dd class="num">{ratio(d.stats.beta, 2)}</dd>
              {:else}
                <dt>{t('Apertura')}</dt><dd class="num">{ratio(d.stats.open, 2)}</dd>
                <dt>{t('Chiusura precedente')}</dt><dd class="num">{ratio(d.stats.prevClose, 2)}</dd>
              {/if}
              <dt>{t('Minimo e massimo di oggi')}</dt><dd class="num">{d.stats.dayLow != null ? num(d.stats.dayLow, 2) + ' – ' + num(d.stats.dayHigh, 2) : '–'}</dd>
              <dt>{t('Volume medio')}</dt><dd class="num">{d.stats.avgVolume ? bigMoney(d.stats.avgVolume) : '–'}</dd>
            </dl>
          </section>

          {#if isStock && (d.analyst.count || d.analyst.trend)}
            <section class="blk">
              <h3>{t('Analisti')}</h3>
              <div class="an">
                <Rating c={{ symbol: sym, rating: ratingOf(d.analyst.key), mean: d.analyst.mean, analysts: d.analyst.count, fetched: 0 }} />
                {#if d.analyst.count}<span class="muted small">{t('{n} analisti', { n: d.analyst.count })}</span>{/if}
              </div>
              {#if d.analyst.trend && trendTot}
                <div class="dist" aria-label={t('Raccomandazioni di questo mese')}>
                  {#each [['strongBuy', tk('Strong Buy'), 'sb'], ['buy', tk('Buy'), 'b'], ['hold', tk('Hold'), 'h'], ['sell', tk('Sell'), 's'], ['strongSell', tk('Strong Sell'), 'ss']] as [k, l, c]}
                    {@const v = d.analyst.trend[k as keyof typeof d.analyst.trend]}
                    <div class="dr"><span>{t(l)}</span><div class="db"><i class={c} style:width="{(v / trendTot) * 100}%"></i></div><b class="num">{v}</b></div>
                  {/each}
                </div>
              {/if}
              {#if tgt}
                <div class="tg">
                  <span class="label">{t('Prezzo obiettivo a 12 mesi')}</span>
                  <div class="tbar"><span class="rng" style:left="{tgt.l * 100}%" style:width="{(tgt.h - tgt.l) * 100}%"></span><i class="now" style:left="{tgt.p * 100}%" title={t('Prezzo attuale')}></i><i class="avg" style:left="{tgt.t * 100}%" title={t('Media')}></i></div>
                  <div class="tl num"><span>{t('min')} {num(d.analyst.low, 2)}</span><span><b>{t('media')} {num(d.analyst.target, 2)}</b> <span class={tone(tgt.up)}>({pct(tgt.up, 1)})</span></span><span>{t('max')} {num(d.analyst.high, 2)}</span></div>
                </div>
              {/if}
              {#if d.analyst.changes.length}
                <ul class="chg">
                  {#each d.analyst.changes.slice(0, 5) as c}
                    <li><span class="faint num">{dfmt(c.date)}</span><span><b>{c.firm}</b> {t(ACTION[c.action] || c.action)}{#if c.to}: {#if c.from && c.from !== c.to}<span class="muted">{c.from} →</span> {/if}{c.to}{/if}</span></li>
                  {/each}
                </ul>
              {/if}
            </section>
          {:else if isFund && (d.holdings.length || d.sectors.length)}
            <section class="blk">
              <h3>{t('Composizione')}</h3>
              {#if d.allocation.stock != null}<p class="muted small">{t('Azioni {a} · Obbligazioni {b} · Liquidità {c}', { a: fr(d.allocation.stock, 0), b: fr(d.allocation.bond, 0), c: fr(d.allocation.cash, 1) })}</p>{/if}
              {#if d.holdings.length}
                <span class="label">{t('Primi titoli')}</span>
                <ul class="hold">{#each d.holdings as h}<li><span class="nm">{h.name}</span><div class="hb"><i style:width="{Math.min(100, h.pct / d.holdings[0].pct * 100)}%"></i></div><b class="num">{num(h.pct, 1)}%</b></li>{/each}</ul>
              {/if}
              {#if d.sectors.length}
                <span class="label">{t('Settori')}</span>
                <ul class="hold">{#each d.sectors.slice(0, 8) as sct}<li><span class="nm">{t(SECT[sct.name] || sct.name)}</span><div class="hb"><i style:width="{Math.min(100, sct.pct / d.sectors[0].pct * 100)}%"></i></div><b class="num">{num(sct.pct, 1)}%</b></li>{/each}</ul>
              {/if}
            </section>
          {/if}
        </div>

        <div class="cols">
          {#if d.events.earnings || d.events.exDividend || d.events.dividend}
            <section class="blk">
              <h3>{t('Prossimi eventi')}</h3>
              <dl class="kv">
                {#if d.events.earnings}<dt>{t('Risultati trimestrali')}</dt><dd>{dfmt(d.events.earnings)}</dd>{/if}
                {#if d.events.exDividend}<dt>{t('Data di stacco del dividendo')}</dt><dd>{dfmt(d.events.exDividend)}</dd>{/if}
                {#if d.events.dividend}<dt>{t('Pagamento del dividendo')}</dt><dd>{dfmt(d.events.dividend)}</dd>{/if}
              </dl>
            </section>
          {/if}
          {#if isTauri()}
            <section class="blk">
              <h3>{t('Avviso di prezzo')}</h3>
              {#each mine as a}
                <div class="al"><span>{a.op === 'above' ? t('Quando sale sopra') : t('Quando scende sotto')} <b class="num">{num(a.price, 2)}</b></span><button class="icon-btn" aria-label={t('Rimuovi')} onclick={() => removeAlert(a.i)}><Icon name="x" size={14} /></button></div>
              {/each}
              <form class="aadd" onsubmit={(e) => { e.preventDefault(); addAlert(); }}>
                <select bind:value={aOp} aria-label={t('Condizione')}><option value="below">{t('Quando scende sotto')}</option><option value="above">{t('Quando sale sopra')}</option></select>
                <input type="number" step="0.01" min="0" bind:value={aPrice} aria-label={t('Prezzo')} />
                <button class="btn" type="submit" disabled={!aPrice}>{t('Avvisami')}</button>
              </form>
              <p class="hint">{t('Notifica di Windows mentre Marea è aperta, al massimo una volta al giorno.')}</p>
            </section>
          {/if}
        </div>

        {#if d.profile.summary || d.profile.sector}
          <section class="blk">
            <h3>{t('Profilo')}</h3>
            <div class="prof">
              {#if d.profile.sector}<span><span class="label">{t('Settore')}</span>{d.profile.sector}</span>{/if}
              {#if d.profile.industry}<span><span class="label">{t('Attività')}</span>{d.profile.industry}</span>{/if}
              {#if d.profile.country}<span><span class="label">{t('Paese')}</span>{d.profile.country}</span>{/if}
              {#if d.profile.employees}<span><span class="label">{t('Dipendenti')}</span><span class="num">{num(d.profile.employees, 0)}</span></span>{/if}
            </div>
            {#if d.profile.summary}<p class="sum" class:clamp={!more}>{summaryTr || d.profile.summary}</p>
              <div class="lnks">
                {#if d.profile.summary.length > 360}<button class="lnk" onclick={() => (more = !more)}>{more ? t('Mostra meno') : t('Mostra tutto')}</button>{/if}
                {#if i18n.lang !== 'en'}<button class="lnk" onclick={() => (summaryTr ? (summaryTr = null) : translateSummary())} disabled={trBusy}>{trBusy ? t('Traduzione in corso…') : summaryTr ? t('Mostra l’originale') : t('Traduci')}</button>{/if}
              </div>{/if}
          </section>
        {/if}
      {:else if busy}
        <div class="cols"><div class="sk box"></div><div class="sk box"></div></div>
      {/if}
      <p class="src faint">{t('Dati di Yahoo Finance, con possibile ritardo. Informazione di mercato, non consulenza.')}</p>
    </div>
  {/if}
</Dialog>

<style>
  .sheet { display: grid; gap: 18px; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
  .id { display: grid; gap: 6px; min-width: 0; }
  .tags { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; font-size: 12.5px; color: var(--text-3); }
  .tags b { color: var(--text); font-size: 13px; }
  .tags span { padding: 1px 8px; border-radius: 99px; background: var(--surface-2); border: 1px solid var(--line); }
  .px { display: flex; align-items: baseline; gap: 12px; flex-wrap: wrap; }
  .px b { font-size: 32px; font-weight: 680; letter-spacing: -0.02em; }
  .px span { font-size: 14px; font-weight: 600; }
  .blk { display: grid; gap: 10px; align-content: start; min-width: 0; }
  h3 { font-size: 14px; font-weight: 650; }
  .ch-h { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 13px; font-weight: 600; }
  .cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)); gap: 22px; align-items: start; }
  .kv { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0; margin: 0; font-size: 13px; }
  .kv dt, .kv dd { padding: 7px 0; border-bottom: 1px solid var(--line); margin: 0; }
  .kv dt { color: var(--text-2); }
  .kv dd { text-align: right; font-weight: 560; }
  .r52 { display: grid; gap: 6px; }
  .bar { position: relative; height: 6px; border-radius: 99px; background: linear-gradient(90deg, color-mix(in oklab, var(--loss) 45%, var(--surface-3)), var(--surface-3), color-mix(in oklab, var(--gain-line) 50%, var(--surface-3))); }
  .bar i { position: absolute; top: -4px; width: 4px; height: 14px; margin-left: -2px; border-radius: 2px; background: var(--text); }
  .ends { display: flex; justify-content: space-between; font-size: 12px; color: var(--text-3); }
  .an { display: flex; align-items: center; gap: 10px; }
  .dist { display: grid; gap: 5px; }
  .dr { display: grid; grid-template-columns: 90px minmax(0, 1fr) 28px; gap: 10px; align-items: center; font-size: 12.5px; }
  .dr b { text-align: right; font-weight: 600; }
  .db { height: 8px; background: var(--surface-2); border-radius: 99px; overflow: hidden; }
  .db i { display: block; height: 100%; border-radius: 99px; }
  .sb { background: var(--gain-line); } .b { background: color-mix(in oklab, var(--gain-line) 60%, var(--surface-3)); } .h { background: oklch(75% 0.12 85); }
  .s { background: color-mix(in oklab, var(--loss) 65%, var(--surface-3)); } .ss { background: var(--loss); }
  .tg { display: grid; gap: 8px; margin-top: 4px; }
  .tbar { position: relative; height: 22px; }
  .tbar::before { content: ''; position: absolute; left: 0; right: 0; top: 10px; height: 2px; background: var(--line-2); border-radius: 2px; }
  .rng { position: absolute; top: 8px; height: 6px; border-radius: 99px; background: var(--accent-soft); }
  .tbar i { position: absolute; top: 3px; width: 3px; height: 16px; margin-left: -1.5px; border-radius: 2px; }
  .tbar .now { background: var(--text); } .tbar .avg { background: var(--accent); }
  .tl { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--text-3); flex-wrap: wrap; }
  .tl b { color: var(--text); font-weight: 600; }
  .chg { list-style: none; margin: 4px 0 0; padding: 0; display: grid; font-size: 12.5px; }
  .chg li { display: grid; grid-template-columns: 92px minmax(0, 1fr); gap: 10px; padding: 6px 0; border-top: 1px solid var(--line); }
  .hold { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; font-size: 12.5px; }
  .hold li { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr) 46px; gap: 10px; align-items: center; }
  .hold .nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .hold b { text-align: right; font-weight: 600; }
  .hb { height: 6px; background: var(--surface-2); border-radius: 99px; overflow: hidden; }
  .hb i { display: block; height: 100%; background: var(--accent); border-radius: 99px; }
  .al { display: flex; justify-content: space-between; align-items: center; font-size: 13px; padding: 4px 0; border-bottom: 1px solid var(--line); }
  .aadd { display: grid; grid-template-columns: minmax(0, 1fr) 110px auto; gap: 8px; }
  .prof { display: flex; flex-wrap: wrap; gap: 10px 24px; font-size: 13px; }
  .prof > span { display: grid; gap: 1px; }
  .sum { font-size: 13.5px; line-height: 1.6; color: var(--text-2); margin: 0; }
  .sum.clamp { display: -webkit-box; -webkit-line-clamp: 4; line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }
  .lnks { display: flex; gap: 16px; }
  .lnk { justify-self: start; border: 0; background: none; color: var(--accent); font-size: 13px; padding: 0; cursor: pointer; }
  .err { display: flex; gap: 8px; align-items: flex-start; color: var(--loss); font-size: 13px; margin: 0; }
  .src { font-size: 11.5px; margin: 0; }
  .small { font-size: 12.5px; }
  .sk { display: block; background: linear-gradient(90deg, var(--surface-2), var(--surface-3), var(--surface-2)); background-size: 200% 100%; animation: sk 1.2s linear infinite; border-radius: var(--r-sm); }
  .sk.w160 { width: 160px; height: 32px; } .sk.chart { height: 260px; } .sk.box { height: 220px; }
  @keyframes sk { from { background-position: 200% 0; } to { background-position: -200% 0; } }
  @media screen and (max-width: 560px) { .px b { font-size: 26px; } .aadd { grid-template-columns: minmax(0, 1fr) 100px; } .aadd .btn { grid-column: 1 / -1; } .chg li { grid-template-columns: 1fr; gap: 0; } }
</style>
