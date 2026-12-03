<script lang="ts">
  import { compact } from '../core/format';
  import { monotonePath, niceTicks } from '../core/smooth';

  export interface Line { name: string; color: string; pts: [number, number][]; dash?: boolean; width?: number; area?: boolean }
  let { lines, band = null, xLabel = (x: number) => String(x), yLabel = (v: number) => compact(v), height = 240, marker = null, xTicks = null, ariaLabel }:
    { lines: Line[]; band?: { lo: [number, number][]; hi: [number, number][]; color: string } | null; xLabel?: (x: number) => string; yLabel?: (v: number) => string;
      height?: number; marker?: { x: number; label: string } | null; xTicks?: number[] | null; ariaLabel: string } = $props();

  const W = 760, ML = 6, MR = 64, MT = 12, MB = 26;
  const c = $derived.by(() => {
    const all = [...lines.flatMap((l) => l.pts), ...(band ? [...band.lo, ...band.hi] : [])];
    const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs);
    const ticks = niceTicks(Math.min(0, ...ys), Math.max(1, ...ys) * 1.04, 5), lo = ticks[0], hi = ticks[ticks.length - 1];
    const iw = W - ML - MR, ih = height - MT - MB;
    const X = (x: number) => ML + ((x - x0) / (x1 - x0 || 1)) * iw;
    const Y = (v: number) => MT + (1 - (v - lo) / (hi - lo || 1)) * ih;
    const span = x1 - x0, step = span > 40 ? 10 : span > 16 ? 5 : span > 8 ? 2 : 1;
    const xt: number[] = xTicks ? xTicks.filter((x) => x >= x0 && x <= x1) : [];
    if (!xTicks) for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) xt.push(x);
    return { X, Y, ticks, xt, iw, ih, base: Y(Math.max(lo, 0)) };
  });
  const path = (pts: [number, number][]) => monotonePath(pts.map(([x, y]) => [c.X(x), c.Y(y)]));
</script>

<svg viewBox="0 0 {W} {height}" width="100%" role="img" aria-label={ariaLabel} class="lc">
  {#each c.ticks as v}
    <line x1={ML} x2={W - MR} y1={c.Y(v)} y2={c.Y(v)} class="grid" />
    <text x={W - MR + 8} y={c.Y(v) + 4} class="ax">{yLabel(v)}</text>
  {/each}
  {#each c.xt as x}<text x={c.X(x)} y={height - 6} text-anchor="middle" class="ax">{xLabel(x)}</text>{/each}
  {#if band}
    <polygon points={[...band.hi.map(([x, y]) => `${c.X(x)},${c.Y(y)}`), ...[...band.lo].reverse().map(([x, y]) => `${c.X(x)},${c.Y(y)}`)].join(' ')} fill={band.color} opacity="0.14" />
  {/if}
  {#each lines as l}
    {#if l.area && l.pts.length > 1}
      <path d="{path(l.pts)} L{c.X(l.pts[l.pts.length - 1][0])},{c.base} L{c.X(l.pts[0][0])},{c.base} Z" fill={l.color} opacity="0.1" />
    {/if}
    <path d={path(l.pts)} fill="none" stroke={l.color} stroke-width={l.width ?? 2} stroke-dasharray={l.dash ? '5 4' : undefined} stroke-linecap="round" />
  {/each}
  {#if marker}
    <line x1={c.X(marker.x)} x2={c.X(marker.x)} y1={MT} y2={height - MB} class="mk" />
    <text x={c.X(marker.x) + 6} y={MT + 12} class="mkl">{marker.label}</text>
  {/if}
</svg>
<ul class="lg">
  {#each lines as l}<li><i style="background:{l.color}" class:dash={l.dash}></i>{l.name}</li>{/each}
</ul>

<style>
  .lc { display: block; overflow: visible; }
  .grid { stroke: var(--line); stroke-width: 1; }
  .ax { font-size: 11px; fill: var(--text-3); font-variant-numeric: tabular-nums; }
  .mk { stroke: var(--text-3); stroke-dasharray: 3 3; }
  .mkl { font-size: 11px; fill: var(--text-2); font-weight: 600; }
  .lg { list-style: none; display: flex; gap: 6px 16px; flex-wrap: wrap; padding: 0; margin: 8px 0 0; font-size: 12px; color: var(--text-2); }
  .lg li { display: inline-flex; gap: 6px; align-items: center; }
  .lg i { width: 14px; height: 3px; border-radius: 2px; }
  .lg i.dash { background-image: linear-gradient(90deg, transparent 50%, var(--surface) 50%) !important; background-size: 6px 3px; }
</style>
