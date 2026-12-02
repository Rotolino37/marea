<script lang="ts">
  import { app } from '../stores/app.svelte';
  import { t } from '../i18n/index.svelte';
  import { MODELS, simulateModel } from '../core/benchmark';
  import type { PortfolioResult } from '../core/engine';
  import { compact, dateLong, money, monthShort, pct, tone } from '../core/format';
  import { downsample, monotonePath, niceTicks } from '../core/smooth';

  let { result: r }: { result: PortfolioResult } = $props();
  const cur = $derived(app.displayCurrency);
  let sel = $state<string>(app.settings.benchmark || 'world');
  let loading = $state(true);

  $effect(() => {
    const syms = [...new Set(MODELS.flatMap((m) => m.parts.map((p) => p.symbol)))];
    app.loadExtraHistory(syms).finally(() => (loading = false));
  });

  // solo i giorni in cui hai titoli: confronta le scelte di investimento, non la liquidità
  const base = $derived(r.series.filter((p) => p.traded > 0.5 || p.holdings > 0.5));
  const rows = $derived.by(() => MODELS.map((m) => {
    const vals = loading ? null : simulateModel(base, m.parts, app.history);
    const end = vals?.[vals.length - 1] ?? null;
    return { m, vals, end };
  }));
  const mine = $derived(base.length ? base[base.length - 1].holdings : 0);
  const traded = $derived(base.length ? base[base.length - 1].traded : 0);
  const chosen = $derived(rows.find((x) => x.m.id === sel) || rows[0]);

  let width = $state(700);
  let hover = $state<number | null>(null);
  const H = 280, ML = 6, MR = 56, MT = 12, MB = 26;
  const g = $derived.by(() => {
    if (base.length < 2 || !chosen?.vals) return null;
    const W = Math.max(240, width), iw = W - ML - MR, ih = H - MT - MB;
    const t0 = base[0].t, t1 = base[base.length - 1].t;
    const X = (t: number) => ML + ((t - t0) / (t1 - t0 || 1)) * iw;
    const a = base.map((p) => app.disp(p.holdings, p.d)), b = chosen.vals.map((v, i) => app.disp(v, base[i].d)), c = base.map((p) => app.disp(p.traded, p.d));
    let lo = Math.min(...a, ...b, ...c), hi = Math.max(...a, ...b, ...c);
    lo = Math.max(0, lo); const ticks = niceTicks(lo, hi, 4); lo = ticks[0]; hi = ticks[ticks.length - 1];
    const Y = (v: number) => MT + (1 - (v - lo) / (hi - lo || 1)) * ih;
    const idx = base.map((_, i) => i);
    const line = (arr: number[]) => monotonePath(downsample(idx, Math.round(iw / 4), (i) => arr[i]).map((i) => [X(base[i].t), Y(arr[i])]));
    const days = (t1 - t0) / 864e5;
    const xt = [0, 0.25, 0.5, 0.75, 1].map((f) => { const d = new Date(t0 + (t1 - t0) * f); return { x: ML + iw * f, l: days > 400 ? `${monthShort(d.getUTCMonth())} ${String(d.getUTCFullYear()).slice(2)}` : `${d.getUTCDate()} ${monthShort(d.getUTCMonth())}` }; });
    return { W, iw, X, Y, a, b, c, mineD: line(a), benchD: line(b), invD: line(c), ticks, xt };
  });
  function move(e: PointerEvent) {
    if (!g) return;
    const rc = (e.currentTarget as SVGElement).getBoundingClientRect();
    const x = ((e.clientX - rc.left) * g.W) / rc.width;
    const tt = base[0].t + ((x - ML) / g.iw) * (base[base.length - 1].t - base[0].t);
    let i = base.findIndex((p) => p.t >= tt); if (i < 0) i = base.length - 1;
    hover = i;
  }
</script>

<section class="card">
  <div class="card-h">
    <div><h2>{t('Se avessi investito in…')}</h2>
      <p class="hint">{t('Gli stessi importi, negli stessi giorni dei tuoi acquisti e delle tue vendite, in un portafoglio modello. Senza commissioni né ribilanciamenti.')}</p></div>
  </div>
  {#if loading}
    <div class="card-b muted">{t('Carico lo storico dei portafogli modello…')}</div>
  {:else}
    <div class="wrap">
      <div class="models" role="radiogroup" aria-label={t('Portafoglio modello')}>
        {#each rows as x (x.m.id)}
          {@const diff = x.end != null ? x.end - mine : null}
          <button role="radio" aria-checked={sel === x.m.id} class:on={sel === x.m.id} disabled={x.end == null} onclick={() => { sel = x.m.id; app.saveSetting('benchmark', x.m.id); }}>
            <span class="nm">{t(x.m.name)}</span>
            {#if x.end != null}
              <span class="num v">{money(app.disp(x.end), cur, 0)}</span>
              <span class="num d {tone(diff ? -diff : 0)}">{diff! > 0 ? t('{x} in più del tuo', { x: money(app.disp(diff!), cur, 0) }) : t('{x} in meno del tuo', { x: money(app.disp(-diff!), cur, 0) })}</span>
            {:else}<span class="faint d">{t('Storico non disponibile')}</span>{/if}
          </button>
        {/each}
      </div>
      <div class="chart" bind:clientWidth={width}>
        {#if g && chosen}
          <div class="lg">
            <span><i style="background:var(--accent)"></i>{t('I tuoi titoli')} <b class="num">{money(app.disp(mine), cur, 0)}</b> <small class={tone(mine - traded)}>{pct(traded ? (mine / traded - 1) * 100 : 0)}</small></span>
            <span><i style="background:var(--c3)"></i>{t(chosen.m.name)} <b class="num">{money(app.disp(chosen.end || 0), cur, 0)}</b> <small class={tone((chosen.end || 0) - traded)}>{pct(traded ? ((chosen.end || 0) / traded - 1) * 100 : 0)}</small></span>
            <span><i class="dash"></i>{t('Investito netto')}</span>
          </div>
          <svg width="100%" height={H} viewBox="0 0 {g.W} {H}" role="img" aria-label={t("Confronto con il portafoglio modello")} onpointermove={move} onpointerleave={() => (hover = null)}>
            {#each g.ticks as v}<line x1={ML} x2={g.W - MR} y1={g.Y(v)} y2={g.Y(v)} class="grid" /><text x={g.W - MR + 8} y={g.Y(v) + 4} class="ax">{compact(v)}</text>{/each}
            {#each g.xt as x, k}<text x={x.x} y={H - 7} text-anchor={k === 0 ? 'start' : k === g.xt.length - 1 ? 'end' : 'middle'} class="ax">{x.l}</text>{/each}
            <path d={g.invD} fill="none" stroke="var(--invested)" stroke-width="1.4" stroke-dasharray="4 4" />
            {#key sel}<path d={g.benchD} fill="none" stroke="var(--c3)" stroke-width="2.2" pathLength="1" class="draw" />{/key}
            <path d={g.mineD} fill="none" stroke="var(--accent)" stroke-width="2.4" />
            {#if hover != null}
              {@const x = g.X(base[hover].t)}
              <line x1={x} x2={x} y1={MT} y2={H - MB} class="cross" />
              <circle cx={x} cy={g.Y(g.a[hover])} r="4.5" fill="var(--accent)" stroke="var(--surface)" stroke-width="2" />
              <circle cx={x} cy={g.Y(g.b[hover])} r="4.5" fill="var(--c3)" stroke="var(--surface)" stroke-width="2" />
            {/if}
          </svg>
          {#if hover != null}
            <div class="tip" style="left:{Math.max(100, Math.min(width - 100, g.X(base[hover].t) * (width / g.W)))}px">
              <b>{dateLong(base[hover].d)}</b>
              <div><span>{t('I tuoi titoli')}</span><span class="num">{money(g.a[hover], cur, 0)}</span></div>
              <div><span>{t(chosen.m.name)}</span><span class="num">{money(g.b[hover], cur, 0)}</span></div>
              <div><span>{t('Investito netto')}</span><span class="num">{money(g.c[hover], cur, 0)}</span></div>
            </div>
          {/if}
          <p class="note">{t(chosen.m.note)} {chosen.m.parts.map((p) => `${Math.round(p.w * 100)}% ${p.label} (${p.symbol})`).join(' · ')}</p>
        {/if}
      </div>
    </div>
  {/if}
</section>

<style>
  .card-h p { margin-top: 4px; max-width: 80ch; }
  .wrap { display: grid; gap: 16px; padding: 14px 20px 18px; }
  .models { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
  @media (max-width: 900px) { .models { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .models button { display: grid; text-align: left; gap: 1px; border: 1px solid var(--line); background: var(--surface); border-radius: 10px; padding: 9px 12px; }
  .models button:hover { background: var(--surface-2); }
  .models button.on { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
  .models button:disabled { opacity: 0.55; }
  .nm { font-weight: 600; font-size: 13px; }
  .v { font-size: 15px; font-weight: 640; }
  .d { font-size: 12px; }
  .chart { position: relative; min-width: 0; }
  .lg { display: flex; gap: 16px; flex-wrap: wrap; font-size: 12.5px; color: var(--text-2); margin-bottom: 6px; }
  .lg i { display: inline-block; width: 12px; height: 3px; border-radius: 2px; margin-right: 6px; vertical-align: 3px; }
  .lg i.dash { background: repeating-linear-gradient(90deg, var(--invested) 0 4px, transparent 4px 7px); }
  .lg b { color: var(--text); margin-left: 4px; }
  svg { display: block; cursor: crosshair; }
  .ax { font: 500 11.5px var(--font); fill: var(--text-3); }
  .grid { stroke: var(--line); stroke-dasharray: 2 4; }
  .cross { stroke: var(--line-2); }
  .draw { stroke-dasharray: 1; stroke-dashoffset: 1; animation: draw 0.9s var(--ease) forwards; }
  @keyframes draw { to { stroke-dashoffset: 0; } }
  .tip { position: absolute; top: 30px; transform: translateX(-50%); background: var(--surface); border: 1px solid var(--line-2); border-radius: var(--r); padding: 9px 12px; font-size: 12.5px; min-width: 190px; box-shadow: var(--shadow); pointer-events: none; }
  .tip b { display: block; color: var(--text-2); margin-bottom: 4px; }
  .tip div { display: flex; justify-content: space-between; gap: 12px; line-height: 1.7; }
  .note { font-size: 12px; color: var(--text-3); margin-top: 6px; }
</style>
