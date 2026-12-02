<script lang="ts">
  import { t } from '../i18n/index.svelte';
  import type { SeriesPoint } from '../core/engine';
  import { compact, dateLong, money, monthShort, pct } from '../core/format';
  import { downsample, monotonePath, niceTicks } from '../core/smooth';

  let { points, mode = 'value', style = 'smooth', currency = 'EUR', height = 320, label = '' }:
    { points: SeriesPoint[]; mode?: 'value' | 'gain'; style?: 'smooth' | 'linear' | 'candle'; currency?: string; height?: number; label?: string } = $props();

  let width = $state(800);
  let hover = $state<number | null>(null);
  const uid = 'pc' + Math.random().toString(36).slice(2, 8);
  const ML = 8, MR = 58, MT = 16, MB = 28;

  const g = $derived.by(() => {
    const W = Math.max(320, width), H = height, iw = W - ML - MR, ih = H - MT - MB;
    const pts = points;
    if (pts.length < 2) return null;
    const t0 = pts[0].t, t1 = pts[pts.length - 1].t;
    const X = (t: number) => ML + ((t - t0) / (t1 - t0 || 1)) * iw;
    let lo = Infinity, hi = -Infinity;
    for (const p of pts) {
      const vs = mode === 'gain' ? [p.gain] : [p.value, p.invested];
      for (const v of vs) { if (v < lo) lo = v; if (v > hi) hi = v; }
    }
    if (mode === 'gain') { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    else lo = Math.max(0, lo - (hi - lo) * 0.25);
    const pad = (hi - lo) * 0.08 || 1; hi += pad; if (mode === 'gain') lo -= pad;
    const ticks = niceTicks(lo, hi, 4);
    lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]);
    const Y = (v: number) => MT + (1 - (v - lo) / (hi - lo || 1)) * ih;
    // la curva si spezza a ogni versamento: lo smussamento vale fra un versamento e l'altro, il salto resta netto
    const yv = (p: SeriesPoint) => (mode === 'gain' ? p.gain : p.value);
    const segs: SeriesPoint[][] = [];
    let seg: SeriesPoint[] = [];
    pts.forEach((p, k) => {
      if (mode === 'value' && k > 0 && Math.abs(p.invested - pts[k - 1].invested) > 0.005 && seg.length) { segs.push(seg); seg = []; }
      seg.push(p);
    });
    segs.push(seg);
    const budget = Math.max(40, Math.round(iw / 3));
    const main = segs.map((sg, k) => {
      const n = Math.max(2, Math.round((budget * sg.length) / pts.length));
      const xy = downsample(sg, n, yv).map((p) => [X(p.t), Y(yv(p))] as [number, number]);
      return style === 'linear' ? xy.map(([x, y], i) => `${i || k ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('') : monotonePath(xy, k === 0);
    }).join('');
    // candele: apertura = chiusura del periodo precedente, massimo e minimo dei valori giornalieri del periodo
    const candles: { x: number; w: number; o: number; h: number; l: number; c: number; d0: string; d1: string }[] = [];
    if (style === 'candle') {
      const maxC = Math.max(8, Math.floor(iw / 12));
      const k = Math.max(1, Math.ceil(pts.length / maxC));
      let prevC = yv(pts[0]);
      for (let i = 0; i < pts.length; i += k) {
        const b = pts.slice(i, i + k);
        const vals = b.map(yv);
        const o = prevC, c = vals[vals.length - 1];
        candles.push({ x: X((b[0].t + b[b.length - 1].t) / 2), w: 0, o, c, h: Math.max(o, ...vals), l: Math.min(o, ...vals), d0: b[0].d, d1: b[b.length - 1].d });
        prevC = c;
      }
      const w = Math.max(2, Math.min(14, (iw / candles.length) * 0.7));
      for (const cd of candles) cd.w = w;
    }
    // versato: gradini (cambia solo con i versamenti)
    let inv = '', invRev = '';
    const steps: [number, number][] = [];
    if (mode === 'value') {
      let prev: number | null = null;
      for (const p of pts) {
        const x = X(p.t), y = Y(p.invested);
        if (prev == null) steps.push([x, y]);
        else if (Math.abs(p.invested - prev) > 0.005) { steps.push([x, Y(prev)]); steps.push([x, y]); }
        prev = p.invested;
      }
      steps.push([X(t1), Y(pts[pts.length - 1].invested)]);
      inv = steps.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
      invRev = steps.slice().reverse().map(([x, y]) => `L${x.toFixed(1)} ${y.toFixed(1)}`).join('');
    }
    const baseY = Y(mode === 'gain' ? 0 : lo);
    const area = `${main}L${X(t1).toFixed(1)} ${baseY.toFixed(1)}L${X(t0).toFixed(1)} ${baseY.toFixed(1)}Z`;
    const band = mode === 'value' ? `${main}${invRev}Z` : '';
    const aboveClip = mode === 'value' ? `M${ML} 0L${W} 0L${W} ${steps[steps.length - 1][1]}${steps.slice().reverse().map(([x, y]) => `L${x.toFixed(1)} ${y.toFixed(1)}`).join('')}L${ML} ${steps[0][1]}Z` : '';
    const days = (t1 - t0) / 864e5;
    const nx = W < 560 ? 3 : 5;
    const xt = Array.from({ length: nx }, (_, i) => {
      const t = t0 + ((t1 - t0) * i) / (nx - 1), d = new Date(t);
      return { x: ML + (iw * i) / (nx - 1), l: days > 400 ? `${monthShort(d.getUTCMonth())} ${String(d.getUTCFullYear()).slice(2)}` : `${d.getUTCDate()} ${monthShort(d.getUTCMonth())}`, a: i === 0 ? 'start' : i === nx - 1 ? 'end' : 'middle' };
    });
    const deposits = mode === 'value' ? steps.filter((_, i) => i > 0 && i % 2 === 0 && i < steps.length - 1) : [];
    const last = pts[pts.length - 1];
    return { W, H, iw, ih, X, Y, main, inv, candles, area, band, aboveClip, ticks: ticks.filter((v) => v >= lo && v <= hi), xt, zeroY: Y(0), last, deposits: deposits.length <= 60 ? deposits : [], lo, hi };
  });

  function onMove(e: PointerEvent) {
    if (!g) return;
    const svg = e.currentTarget as SVGSVGElement;
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) * g.W) / r.width;
    const t = points[0].t + ((x - ML) / g.iw) * (points[points.length - 1].t - points[0].t);
    let a = 0, b = points.length - 1;
    while (a < b) { const m = (a + b) >> 1; if (points[m].t < t) a = m + 1; else b = m; }
    if (a > 0 && Math.abs(points[a - 1].t - t) < Math.abs(points[a].t - t)) a--;
    hover = a;
  }
  const hp = $derived(hover != null && g ? points[Math.min(hover, points.length - 1)] : null);
  const lineColor = $derived(mode === 'gain' ? (g && g.last.gain < 0 ? 'var(--loss-line)' : 'var(--gain-line)') : 'var(--accent)');
</script>

<div class="wrap" bind:clientWidth={width} style="height:{height}px">
  {#if !g}
    <div class="empty">{t("Servono almeno due giorni di dati per disegnare il grafico.")}</div>
  {:else}
    {#key points.length + mode + style + points[0].d}
    <svg width={g.W} height={g.H} viewBox="0 0 {g.W} {g.H}" role="img" aria-label={label || t('Andamento del portafoglio')} onpointermove={onMove} onpointerdown={onMove} onpointerleave={() => (hover = null)}>
      <defs>
        <linearGradient id="{uid}a" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color={mode === 'gain' ? 'var(--gain-line)' : 'var(--accent)'} stop-opacity="0.22" />
          <stop offset="1" stop-color={mode === 'gain' ? 'var(--gain-line)' : 'var(--accent)'} stop-opacity="0" />
        </linearGradient>
        <linearGradient id="{uid}l" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stop-color="var(--loss-line)" stop-opacity="0.22" /><stop offset="1" stop-color="var(--loss-line)" stop-opacity="0" />
        </linearGradient>
        {#if mode === 'value'}<clipPath id="{uid}up"><path d={g.aboveClip} /></clipPath>{/if}
        <clipPath id="{uid}z1"><rect x="0" y="0" width={g.W} height={Math.max(0, g.zeroY)} /></clipPath>
        <clipPath id="{uid}z2"><rect x="0" y={g.zeroY} width={g.W} height={Math.max(0, g.H - g.zeroY)} /></clipPath>
      </defs>

      {#each g.ticks as v}
        <line x1={ML} x2={g.W - MR} y1={g.Y(v)} y2={g.Y(v)} class={v === 0 && mode === 'gain' ? 'zero' : 'grid'} />
        <text x={g.W - MR + 8} y={g.Y(v) + 4} class="ax">{compact(v)}</text>
      {/each}
      {#each g.xt as xt}<text x={xt.x} y={g.H - 8} text-anchor={xt.a} class="ax">{xt.l}</text>{/each}

      {#if style === 'candle'}
        {#if mode === 'value'}
          <path d={g.inv} fill="none" stroke="var(--invested)" stroke-width="1.6" stroke-dasharray="4 4" />
          {#each g.deposits as [x, y]}<circle cx={x} cy={y} r="2.6" fill="var(--surface)" stroke="var(--invested)" stroke-width="1.4" />{/each}
        {/if}
        <g class="fadein">
          {#each g.candles as cd}
            {@const up = cd.c >= cd.o}
            <line x1={cd.x} x2={cd.x} y1={g.Y(cd.h)} y2={g.Y(cd.l)} stroke={up ? 'var(--gain-line)' : 'var(--loss-line)'} stroke-width="1.2" />
            <rect x={cd.x - cd.w / 2} y={g.Y(Math.max(cd.o, cd.c))} width={cd.w} height={Math.max(1, Math.abs(g.Y(cd.o) - g.Y(cd.c)))} rx="1.5"
              fill={up ? 'var(--gain-line)' : 'var(--loss-line)'} fill-opacity={up ? 0.9 : 0.9} />
          {/each}
        </g>
      {:else if mode === 'value'}
        <path d={g.area} fill="url(#{uid}a)" class="fadein" />
        <path d={g.band} fill="var(--loss-line)" fill-opacity="0.16" class="fadein" />
        <path d={g.band} fill="var(--gain-line)" fill-opacity="0.2" clip-path="url(#{uid}up)" class="fadein" />
        <path d={g.inv} fill="none" stroke="var(--invested)" stroke-width="1.6" stroke-dasharray="4 4" />
        {#each g.deposits as [x, y]}<circle cx={x} cy={y} r="2.6" fill="var(--surface)" stroke="var(--invested)" stroke-width="1.4" />{/each}
      {:else}
        <path d={g.area} fill="url(#{uid}a)" clip-path="url(#{uid}z1)" class="fadein" />
        <path d={g.area} fill="url(#{uid}l)" clip-path="url(#{uid}z2)" class="fadein" />
      {/if}
      {#if style === 'candle'}
        <!-- nessuna linea: le candele bastano -->
      {:else if mode === 'gain'}
        <path d={g.main} fill="none" stroke="var(--gain-line)" stroke-width="2.2" clip-path="url(#{uid}z1)" pathLength="1" class="draw" />
        <path d={g.main} fill="none" stroke="var(--loss-line)" stroke-width="2.2" clip-path="url(#{uid}z2)" pathLength="1" class="draw" />
      {:else}
        <path d={g.main} fill="none" stroke={lineColor} stroke-width="2.4" pathLength="1" class="draw" />
      {/if}

      {#if hp}
        {@const x = g.X(hp.t)}
        <line x1={x} x2={x} y1={MT} y2={g.H - MB} class="cross" />
        {#if mode === 'value'}<circle cx={x} cy={g.Y(hp.invested)} r="4" fill="var(--invested)" stroke="var(--surface)" stroke-width="2" />{/if}
        <circle cx={x} cy={g.Y(mode === 'gain' ? hp.gain : hp.value)} r="5" fill={mode === 'gain' ? (hp.gain < 0 ? 'var(--loss-line)' : 'var(--gain-line)') : 'var(--accent)'} stroke="var(--surface)" stroke-width="2.2" />
      {:else}
        <circle cx={g.X(g.last.t)} cy={g.Y(mode === 'gain' ? g.last.gain : g.last.value)} r="4.5" fill={lineColor} stroke="var(--surface)" stroke-width="2" />
      {/if}
    </svg>
    {/key}
    {#if hp}
      {@const left = Math.max(110, Math.min(g.W - 120, (g.X(hp.t) / g.W) * width))}
      {@const cd = style === 'candle' ? g.candles.find((c) => c.d0 <= hp.d && hp.d <= c.d1) : null}
      <div class="tip" style="left:{left}px">
        <b>{cd && cd.d0 !== cd.d1 ? `${dateLong(cd.d0)} – ${dateLong(cd.d1)}` : dateLong(hp.d)}</b>
        {#if cd}
          <div class="ohlc num">
            <span>{t('Apertura')}</span><span>{money(cd.o, currency)}</span><span>{t('Massimo')}</span><span>{money(cd.h, currency)}</span>
            <span>{t('Minimo')}</span><span>{money(cd.l, currency)}</span><span>{t('Chiusura')}</span><span class={cd.c >= cd.o ? 'up' : 'down'}>{money(cd.c, currency)}</span>
          </div>
        {:else if mode === 'value'}
          <div class="tr"><span><i style="background:var(--accent)"></i>{t("Valore")}</span><span class="num">{money(hp.value, currency)}</span></div>
          <div class="tr"><span><i style="background:var(--invested)"></i>{t("Versato")}</span><span class="num">{money(hp.invested, currency)}</span></div>
        {/if}
        {#if !cd}
        <div class="tr"><span><i style="background:{hp.gain < 0 ? 'var(--loss-line)' : 'var(--gain-line)'}"></i>{t("Guadagno")}</span><span class="num {hp.gain < 0 ? 'down' : 'up'}">{money(hp.gain, currency, 2, true)} <small>{pct(hp.invested ? (hp.gain / hp.invested) * 100 : 0)}</small></span></div>
        {/if}
      </div>
    {/if}
  {/if}
</div>

<style>
  .wrap { position: relative; width: 100%; }
  svg { display: block; touch-action: pan-y; cursor: crosshair; }
  .ax { font: 500 11.5px var(--font); fill: var(--text-3); font-variant-numeric: tabular-nums; }
  .grid { stroke: var(--line); stroke-dasharray: 2 4; }
  .zero { stroke: var(--line-2); }
  .cross { stroke: var(--line-2); }
  .draw { stroke-linejoin: round; stroke-linecap: round; stroke-dasharray: 1; stroke-dashoffset: 1; animation: draw 1.1s var(--ease) forwards; }
  .fadein { animation: fade 0.8s 0.3s ease backwards; }
  @keyframes draw { to { stroke-dashoffset: 0; } }
  @media (prefers-reduced-motion: reduce) { .draw { stroke-dashoffset: 0; animation: none; } }
  .empty { height: 100%; display: grid; place-items: center; color: var(--text-3); }
  .tip { position: absolute; top: 6px; transform: translateX(-50%); pointer-events: none; background: var(--surface); border: 1px solid var(--line-2); border-radius: var(--r); padding: 10px 12px; font-size: 12.5px; min-width: 210px; box-shadow: var(--shadow); }
  .tip b { display: block; font-weight: 600; color: var(--text-2); margin-bottom: 6px; }
  .tr { display: flex; justify-content: space-between; gap: 14px; line-height: 1.75; }
  .tr span:first-child { color: var(--text-2); display: inline-flex; align-items: center; gap: 7px; }
  .tr i { width: 8px; height: 8px; border-radius: 2px; display: inline-block; }
  .ohlc { display: grid; grid-template-columns: auto auto; gap: 2px 14px; line-height: 1.6; }
  .ohlc span:nth-child(odd) { color: var(--text-2); }
  .ohlc span:nth-child(even) { text-align: right; }
  .tr small { color: inherit; opacity: 0.8; margin-left: 4px; }
</style>
