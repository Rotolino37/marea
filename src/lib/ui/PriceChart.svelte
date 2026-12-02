<script lang="ts" module>
  export type ChartType = 'area' | 'line' | 'candle' | 'bars';
</script>

<script lang="ts">
  import { t, tk } from '../i18n/index.svelte';
  import type { Candle } from '../core/types';
  import { compact, localeName, monthShort, money, num, pct } from '../core/format';
  import { monotonePath, niceTicks } from '../core/smooth';

  interface Marker { t: number; side: 'buy' | 'sell'; price: number; qty: number }

  let { candles, type = 'area', currency = 'EUR', intraday = false, avg = null, markers = [], height = 420 }:
    { candles: Candle[]; type?: ChartType; currency?: string; intraday?: boolean; avg?: number | null; markers?: Marker[]; height?: number } = $props();

  let width = $state(900);
  let hover = $state<number | null>(null);
  const uid = 'px' + Math.random().toString(36).slice(2, 8);
  const ML = 6, MR = 64, MT = 34, MB = 26;

  const g = $derived.by(() => {
    const W = Math.max(320, width), H = height;
    const n = candles.length;
    if (n < 2) return null;
    const volH = Math.round((H - MT - MB) * 0.16), gap = 10;
    const ih = H - MT - MB - volH - gap, iw = W - ML - MR;
    const step = iw / n, bw = Math.max(1, Math.min(14, step * 0.68));
    const X = (i: number) => ML + step * (i + 0.5);
    let lo = Infinity, hi = -Infinity, vmax = 0;
    const useHL = type === 'candle' || type === 'bars';
    for (const c of candles) { lo = Math.min(lo, useHL ? c.l : c.c); hi = Math.max(hi, useHL ? c.h : c.c); vmax = Math.max(vmax, c.v); }
    if (avg != null && avg > lo * 0.85 && avg < hi * 1.15) { lo = Math.min(lo, avg); hi = Math.max(hi, avg); }
    const pad = (hi - lo) * 0.08 || hi * 0.01 || 1; lo -= pad; hi += pad;
    const ticks = niceTicks(lo, hi, 5).filter((v) => v >= lo && v <= hi);
    const Y = (v: number) => MT + (1 - (v - lo) / (hi - lo)) * ih;
    const volTop = MT + ih + gap;
    const VY = (v: number) => volTop + volH - (vmax ? (v / vmax) * volH : 0);
    const line = monotonePath(candles.map((c, i) => [X(i), Y(c.c)]));
    const area = `${line}L${X(n - 1).toFixed(1)} ${(MT + ih).toFixed(1)}L${X(0).toFixed(1)} ${(MT + ih).toFixed(1)}Z`;
    // etichette dell'asse x: cambio di giorno/mese/anno
    const xt: { x: number; l: string }[] = [];
    const target = Math.max(3, Math.floor(iw / 110));
    const every = Math.max(1, Math.round(n / target));
    for (let i = 0; i < n; i += every) {
      const d = new Date(candles[i].t);
      const span = candles[n - 1].t - candles[0].t;
      xt.push({ x: X(i), l: intraday && span < 2 * 864e5 ? d.toLocaleTimeString(localeName(), { hour: '2-digit', minute: '2-digit' }) : span > 400 * 864e5 ? `${monthShort(d.getMonth())} ${String(d.getFullYear()).slice(2)}` : `${d.getDate()} ${monthShort(d.getMonth())}` });
    }
    const first = candles[0].c, last = candles[n - 1];
    const up = last.c >= first;
    // marcatori: posizione sulla candela più vicina alla data dell'operazione
    const mk = markers.flatMap((m) => {
      if (m.t < candles[0].t - 864e5 || m.t > last.t + 864e5) return [];
      let a = 0, b = n - 1;
      while (a < b) { const mid = (a + b) >> 1; if (candles[mid].t < m.t) a = mid + 1; else b = mid; }
      return [{ ...m, x: X(a), y: Y(m.price) }];
    });
    return { W, H, iw, ih, X, Y, VY, volTop, volH, bw, line, area, ticks, xt, up, last, lo, hi, mk, n };
  });

  function onMove(e: PointerEvent) {
    if (!g) return;
    const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
    const x = ((e.clientX - r.left) * g.W) / r.width;
    hover = Math.max(0, Math.min(g.n - 1, Math.floor(((x - ML) / g.iw) * g.n)));
  }
  const hc = $derived(hover != null ? candles[Math.min(hover, candles.length - 1)] : candles[candles.length - 1]);
  const base = $derived(candles[0]?.c ?? 0);
  const fmtTime = (t: number) => {
    const d = new Date(t);
    return intraday ? d.toLocaleString('it-IT', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('it-IT', { day: '2-digit', month: 'short', year: 'numeric' });
  };
  const color = $derived(g?.up ? 'var(--gain-line)' : 'var(--loss-line)');
</script>

<div class="wrap" bind:clientWidth={width} style="height:{height}px">
  {#if !g}
    <div class="empty">{t("Nessun dato per il periodo scelto.")}</div>
  {:else}
    <div class="readout num" aria-live="off">
      <span class="when">{fmtTime(hc.t)}</span>
      {#if type === 'candle' || type === 'bars'}
        <span><em>{t("Ap.")}</em>{num(hc.o, 2)}</span><span><em>{t("Max")}</em>{num(hc.h, 2)}</span><span><em>{t("Min")}</em>{num(hc.l, 2)}</span><span><em>{t("Ch.")}</em>{num(hc.c, 2)}</span>
      {:else}
        <span><em>{t("Prezzo")}</em>{money(hc.c, currency)}</span>
      {/if}
      <span class={hc.c >= base ? 'up' : 'down'}>{t('{x} nel periodo', { x: pct((hc.c / base - 1) * 100) })}</span>
      {#if hc.v}<span><em>{t("Vol")}</em>{compact(hc.v)}</span>{/if}
    </div>
    <svg width={g.W} height={g.H} viewBox="0 0 {g.W} {g.H}" role="img" aria-label={t("Grafico del prezzo")} onpointermove={onMove} onpointerdown={onMove} onpointerleave={() => (hover = null)}>
      <defs>
        <linearGradient id="{uid}g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color={color} stop-opacity="0.24" /><stop offset="1" stop-color={color} stop-opacity="0" />
        </linearGradient>
      </defs>
      {#each g.ticks as v}
        <line x1={ML} x2={g.W - MR} y1={g.Y(v)} y2={g.Y(v)} class="grid" />
        <text x={g.W - MR + 8} y={g.Y(v) + 4} class="ax">{num(v, v < 10 ? 3 : 2)}</text>
      {/each}
      {#each g.xt as xt}<text x={xt.x} y={g.H - 7} text-anchor="middle" class="ax">{xt.l}</text>{/each}

      {#each candles as c, i}
        <rect x={g.X(i) - g.bw / 2} y={g.VY(c.v)} width={g.bw} height={Math.max(0, g.volTop + g.volH - g.VY(c.v))} class={c.c >= c.o ? 'vu' : 'vd'} />
      {/each}

      {#key type + candles.length + candles[0].t}
        {#if type === 'area' || type === 'line'}
          {#if type === 'area'}<path d={g.area} fill="url(#{uid}g)" class="fadein" />{/if}
          <path d={g.line} fill="none" stroke={color} stroke-width="2" stroke-linejoin="round" pathLength="1" class="draw" />
        {:else if type === 'candle'}
          {#each candles as c, i}
            {@const up = c.c >= c.o}
            <line x1={g.X(i)} x2={g.X(i)} y1={g.Y(c.h)} y2={g.Y(c.l)} class={up ? 'wu' : 'wd'} />
            <rect x={g.X(i) - g.bw / 2} y={g.Y(Math.max(c.o, c.c))} width={g.bw} height={Math.max(1, Math.abs(g.Y(c.o) - g.Y(c.c)))} class={up ? 'cu' : 'cd'} rx="1" />
          {/each}
        {:else}
          {#each candles as c, i}
            {@const up = c.c >= c.o}
            <path d="M{g.X(i)} {g.Y(c.h)}V{g.Y(c.l)}M{g.X(i) - g.bw / 2} {g.Y(c.o)}H{g.X(i)}M{g.X(i)} {g.Y(c.c)}H{g.X(i) + g.bw / 2}" class={up ? 'wu' : 'wd'} stroke-width="1.5" />
          {/each}
        {/if}
      {/key}

      {#if avg != null && avg >= g.lo && avg <= g.hi}
        <line x1={ML} x2={g.W - MR} y1={g.Y(avg)} y2={g.Y(avg)} class="avg" />
        {#if Math.abs(g.Y(avg) - g.Y(g.last.c)) > 22}
          <g transform="translate({g.W - MR + 2},{g.Y(avg) - 10})">
            <rect width={MR - 4} height="20" rx="4" class="avgtag" /><text x="6" y="14" class="avgtxt num">{num(avg, 2)}</text>
          </g>
        {/if}
        <text x={ML + 6} y={g.Y(avg) - 6} class="avglbl">{t("Il tuo prezzo medio")}</text>
      {/if}

      {#each g.mk as m}
        <g transform="translate({m.x},{m.y})" class="mk">
          <title>{t(m.side === 'buy' ? tk('Acquisto di {q} a {p}') : tk('Vendita di {q} a {p}'), { q: num(m.qty, m.qty % 1 ? 2 : 0), p: money(m.price, currency) })}</title>
          {#if m.side === 'buy'}<path d="M0 -1 L5 8 L-5 8 Z" class="mb" transform="translate(0,4)" />{:else}<path d="M0 1 L5 -8 L-5 -8 Z" class="ms" transform="translate(0,-4)" />{/if}
        </g>
      {/each}

      {#if hover != null}
        {@const x = g.X(hover)}
        <line x1={x} x2={x} y1={MT} y2={g.volTop + g.volH} class="cross" />
        <line x1={ML} x2={g.W - MR} y1={g.Y(hc.c)} y2={g.Y(hc.c)} class="cross" />
        {#if type === 'area' || type === 'line'}<circle cx={x} cy={g.Y(hc.c)} r="4.5" fill={color} stroke="var(--surface)" stroke-width="2" />{/if}
      {/if}
      <g transform="translate({g.W - MR + 2},{g.Y(g.last.c) - 10})">
        <rect width={MR - 4} height="20" rx="4" fill={color} /><text x="6" y="14" class="lasttxt num">{num(g.last.c, 2)}</text>
      </g>
    </svg>
  {/if}
</div>

<style>
  .wrap { position: relative; width: 100%; }
  svg { display: block; cursor: crosshair; touch-action: pan-y; }
  .ax { font: 500 11.5px var(--font); fill: var(--text-3); font-variant-numeric: tabular-nums; }
  .grid { stroke: var(--line); stroke-dasharray: 2 4; }
  .cross { stroke: var(--line-2); stroke-dasharray: 3 3; }
  .vu { fill: var(--gain-line); opacity: 0.28; } .vd { fill: var(--loss-line); opacity: 0.28; }
  .wu { stroke: var(--gain-line); } .wd { stroke: var(--loss-line); }
  .cu { fill: var(--gain-line); } .cd { fill: var(--loss-line); }
  .avg { stroke: var(--accent); stroke-dasharray: 6 4; stroke-width: 1.3; }
  .avgtag { fill: var(--accent-soft); stroke: var(--accent); stroke-width: 1; }
  .avgtxt { font: 600 11.5px var(--font); fill: var(--accent-2); }
  .avglbl { font: 600 11px var(--font); fill: var(--accent-2); }
  .lasttxt { font: 650 11.5px var(--font); fill: var(--surface); }
  .mb { fill: var(--gain-line); stroke: var(--surface); stroke-width: 1.5; }
  .ms { fill: var(--loss-line); stroke: var(--surface); stroke-width: 1.5; }
  .mk { cursor: help; }
  .draw { stroke-dasharray: 1; stroke-dashoffset: 1; animation: draw 0.9s var(--ease) forwards; }
  .fadein { animation: fade 0.7s 0.25s ease backwards; }
  @keyframes draw { to { stroke-dashoffset: 0; } }
  @media (prefers-reduced-motion: reduce) { .draw { stroke-dashoffset: 0; animation: none; } }
  .readout { position: absolute; left: 8px; top: 4px; display: flex; gap: 14px; font-size: 12.5px; color: var(--text); flex-wrap: wrap; pointer-events: none; }
  .readout em { font-style: normal; color: var(--text-3); margin-right: 4px; font-weight: 500; }
  .readout .when { color: var(--text-2); font-weight: 600; }
  .empty { height: 100%; display: grid; place-items: center; color: var(--text-3); }
</style>
