<script lang="ts" module>
  export type ChartType = 'area' | 'line' | 'candle' | 'bars';
  export interface Marker { t: number; side: 'buy' | 'sell'; price: number; qty: number }
  export interface Overlay { label: string; color: string; points: [string, number][] }
</script>

<script lang="ts">
  import { AreaSeries, BarSeries, CandlestickSeries, createChart, createSeriesMarkers, HistogramSeries, LineSeries, LineStyle, type IChartApi, type ISeriesApi, type SeriesMarker, type Time } from 'lightweight-charts';
  import { untrack } from 'svelte';
  import { t } from '../i18n/index.svelte';
  import { compact, localeName, money, num, pct, tone } from '../core/format';
  import type { Candle } from '../core/types';

  let { candles, type = 'area', currency = 'EUR', intraday = false, avg = null, markers = [], overlays = [], height = 420 }:
    { candles: Candle[]; type?: ChartType; currency?: string; intraday?: boolean; avg?: number | null; markers?: Marker[]; overlays?: Overlay[]; height?: number } = $props();

  let host: HTMLDivElement | undefined = $state();
  let hover = $state<Candle | null>(null);
  let theme = $state(document.documentElement.dataset.theme || 'light');

  const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  function rgb(token: string, alpha = 1): string {
    paint.clearRect(0, 0, 1, 1);
    paint.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(token).trim() || '#888';
    paint.fillRect(0, 0, 1, 1);
    const [r, g, b] = paint.getImageData(0, 0, 1, 1).data;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  const offset = (ms: number) => new Date(ms).getTimezoneOffset() * 60;
  const stamp = (ms: number): Time => (intraday ? ((Math.floor(ms / 1000) - offset(ms)) as Time) : (new Date(ms).toISOString().slice(0, 10) as Time));
  const rows = $derived.by(() => {
    const m = new Map<string, Candle & { time: Time }>();
    for (const c of candles) { const time = stamp(c.t); m.set(String(time), { ...c, time }); }
    return [...m.values()].sort((a, b) => a.t - b.t);
  });
  const shown = $derived(hover ?? rows[rows.length - 1] ?? null);
  const first = $derived(rows[0]?.c ?? null);
  const digits = $derived(rows.length && rows[rows.length - 1].c < 5 ? 4 : 2);

  $effect(() => {
    const mo = new MutationObserver(() => { theme = document.documentElement.dataset.theme || 'light'; });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  });

  $effect(() => {
    if (!host || rows.length < 2) return;
    void theme;
    const data = rows, kind = type;
    const up = rgb('--gain-line'), down = rgb('--loss-line'), text = rgb('--text-3'), line = rgb('--line');
    const c: IChartApi = createChart(host, {
      autoSize: true,
      layout: { background: { color: 'transparent' }, textColor: text, fontFamily: getComputedStyle(document.body).fontFamily, fontSize: 12, attributionLogo: true },
      grid: { vertLines: { visible: false }, horzLines: { color: line } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.12, bottom: 0.22 } },
      timeScale: { borderVisible: false, timeVisible: intraday, secondsVisible: false, fixLeftEdge: true, fixRightEdge: true },
      crosshair: { vertLine: { color: rgb('--text-3', 0.6), labelBackgroundColor: rgb('--text-2') }, horzLine: { color: rgb('--text-3', 0.6), labelBackgroundColor: rgb('--text-2') } },
      localization: { locale: localeName(), priceFormatter: (v: number) => num(v, digits) },
      handleScroll: { mouseWheel: false, vertTouchDrag: false }, handleScale: { mouseWheel: true },
    });
    const accent = rgb('--accent');
    const common = { priceLineVisible: false, lastValueVisible: true } as const;
    let main: ISeriesApi<any>;
    if (kind === 'candle') { main = c.addSeries(CandlestickSeries, { ...common, upColor: up, downColor: down, wickUpColor: up, wickDownColor: down, borderVisible: false }); main.setData(data.map((x) => ({ time: x.time, open: x.o, high: x.h, low: x.l, close: x.c }))); }
    else if (kind === 'bars') { main = c.addSeries(BarSeries, { ...common, upColor: up, downColor: down, thinBars: false }); main.setData(data.map((x) => ({ time: x.time, open: x.o, high: x.h, low: x.l, close: x.c }))); }
    else {
      main = kind === 'line' ? c.addSeries(LineSeries, { ...common, color: accent, lineWidth: 2 }) : c.addSeries(AreaSeries, { ...common, lineColor: accent, topColor: rgb('--accent', 0.2), bottomColor: rgb('--accent', 0), lineWidth: 2 });
      main.setData(data.map((x) => ({ time: x.time, value: x.c })));
    }
    if (data.some((x) => x.v > 0)) {
      const vol = c.addSeries(HistogramSeries, { priceScaleId: 'vol', priceLineVisible: false, lastValueVisible: false, priceFormat: { type: 'volume' } });
      vol.priceScale().applyOptions({ scaleMargins: { top: 0.86, bottom: 0 } });
      vol.setData(data.map((x) => ({ time: x.time, value: x.v, color: rgb(x.c >= x.o ? '--gain-line' : '--loss-line', 0.35) })));
    }
    if (!intraday) for (const o of overlays) {
      const s = c.addSeries(LineSeries, { ...common, lastValueVisible: false, color: rgb(o.color), lineWidth: 1, crosshairMarkerVisible: false });
      s.setData(o.points.filter(([d]) => d >= String(data[0].time)).map(([time, value]) => ({ time: time as Time, value })));
    }
    if (avg != null) main.createPriceLine({ price: avg, color: rgb('--invested'), lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: untrack(() => t('Tuo prezzo medio')) });
    const at = (ms: number) => { let k = data.findIndex((x) => x.t >= ms - 12 * 3600_000); if (k < 0) k = data.length - 1; return data[k].time; };
    const inside = markers.filter((m) => m.t >= data[0].t - 864e5 && m.t <= data[data.length - 1].t + 864e5).sort((a, b) => a.t - b.t);
    if (inside.length) createSeriesMarkers(main, inside.map((m): SeriesMarker<Time> => ({ time: at(m.t), position: m.side === 'buy' ? 'belowBar' : 'aboveBar', shape: m.side === 'buy' ? 'arrowUp' : 'arrowDown', color: m.side === 'buy' ? accent : down, size: 1 })));
    const byTime = new Map(data.map((x) => [String(x.time), x]));
    c.subscribeCrosshairMove((p) => { const k = p.time == null ? null : typeof p.time === 'object' ? `${p.time.year}-${String(p.time.month).padStart(2, '0')}-${String(p.time.day).padStart(2, '0')}` : String(p.time); hover = k ? byTime.get(k) ?? null : null; });
    c.timeScale().fitContent();
    return () => { hover = null; c.remove(); };
  });
  const when = (x: Candle) => new Date(x.t).toLocaleString(localeName(), intraday ? { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
</script>

<figure style:height="{height}px">
  {#if rows.length < 2}<p class="none">{t('Dati insufficienti per il grafico.')}</p>
  {:else}
    {#if shown}<figcaption class="num">
      <span>{when(shown)}</span><b>{money(shown.c, currency, digits)}</b>
      {#if first}<b class={tone(shown.c - first)}>{pct((shown.c / first - 1) * 100)}</b>{/if}
      {#if type === 'candle' || type === 'bars'}<span class="ohlc">{t('Ap.')} {num(shown.o, digits)} · {t('Max')} {num(shown.h, digits)} · {t('Min')} {num(shown.l, digits)}</span>{/if}
      {#if shown.v}<span class="vol">{t('Vol.')} {compact(shown.v)}</span>{/if}
      {#if !intraday}{#each overlays as o}<span class="ov"><i style:background="var({o.color})"></i>{o.label}</span>{/each}{/if}
    </figcaption>{/if}
    <div class="host" bind:this={host} role="img" aria-label={t('Grafico del prezzo')}></div>
  {/if}
</figure>

<style>
  figure { margin: 0; display: grid; grid-template-rows: auto minmax(0, 1fr); gap: 4px; min-width: 0; }
  figcaption { display: flex; flex-wrap: wrap; gap: 2px 14px; align-items: baseline; font-size: 13px; color: var(--text-3); padding: 0 4px; min-height: 20px; }
  figcaption b { font-weight: 500; color: var(--text); }
  figcaption b.up { color: var(--gain); } figcaption b.down { color: var(--loss); }
  .ov { display: inline-flex; gap: 6px; align-items: center; } .ov i { width: 12px; height: 2px; }
  .host { min-width: 0; min-height: 0; }
  .none { align-self: center; justify-self: center; color: var(--text-3); }
</style>
