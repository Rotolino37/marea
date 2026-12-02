<script lang="ts">
  import { app } from '../stores/app.svelte';
  import { t } from '../i18n/index.svelte';
  import type { PortfolioResult } from '../core/engine';
  import { money, num, pct, tone } from '../core/format';

  let { result: r }: { result: PortfolioResult } = $props();
  const cur = $derived(app.displayCurrency);

  const target = $derived.by<Record<string, number>>(() => { try { return JSON.parse(app.settings.target_alloc || '{}'); } catch { return {}; } });
  const items = $derived.by(() => {
    const it = r.positions.map((p, i) => ({ key: p.key, n: p.name, sym: p.symbol, v: p.value, gain: p.gain, c: `var(--c${(i % 5) + 1})` }));
    if (r.cash > 1) it.push({ key: 'cash', n: t('Liquidità sul conto'), sym: null, v: r.cash, gain: 0, c: 'var(--c6)' });
    const tot = it.reduce((s, x) => s + x.v, 0) || 1;
    let acc = 0;
    return it.map((x) => { const f = x.v / tot; const o = { ...x, f, s: acc }; acc += f; return o; });
  });

  // vista: barra ↔ ciambella, con la linea che si arrotola in un cerchio
  const initial: 'bar' | 'ring' = app.settings.composition_view === 'bar' ? 'bar' : 'ring';
  let view = $state<'bar' | 'ring'>(initial);
  let k = $state(initial === 'ring' ? 1 : 0);
  let hover = $state<string | null>(null);
  let raf = 0;
  function setView(v: 'bar' | 'ring') {
    if (v === view) return;
    view = v; app.saveSetting('composition_view', v);
    const from = k, to = v === 'ring' ? 1 : 0, t0 = performance.now(), dur = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 950;
    cancelAnimationFrame(raf);
    const step = (now: number) => {
      const x = Math.min(1, (now - t0) / dur);
      const e = x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
      k = from + (to - from) * e;
      if (x < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  const W = 320, H = 220, CX = 160, CY = 110, R = 86, L = 300;
  function pt(u: number, kk: number): [number, number] {
    const lx = CX - L / 2 + u * L, ly = CY;
    const a = -Math.PI / 2 + u * Math.PI * 2;
    // la linea sale verso il centro mentre si chiude
    const cx = CX + R * Math.cos(a), cy = CY + R * Math.sin(a);
    return [lx + (cx - lx) * kk, ly + (cy - ly) * kk];
  }
  const paths = $derived(items.map((x) => {
    const gap = items.length > 1 ? 0.0045 : 0;
    const a = x.s + gap / 2, b = x.s + x.f - gap / 2;
    const n = Math.max(2, Math.ceil((b - a) * 360));
    let d = '';
    for (let i = 0; i <= n; i++) { const [px, py] = pt(a + ((b - a) * i) / n, k); d += `${i ? 'L' : 'M'}${px.toFixed(2)} ${py.toFixed(2)}`; }
    return { ...x, d };
  }));
  const sw = $derived(12 + 3 * k);
  const focus = $derived(items.find((x) => x.key === hover) || null);

  // dati a colpo d'occhio
  const gainTot = $derived(r.positions.reduce((s, p) => s + p.gain, 0));
  const contrib = $derived(r.positions.map((p, i) => ({ n: p.symbol?.replace(/\.[A-Z]+$/, '') || p.name, full: p.name, g: p.gain, c: `var(--c${(i % 5) + 1})` })).sort((a, b) => b.g - a.g));
  const maxAbs = $derived(Math.max(1, ...contrib.map((x) => Math.abs(x.g))));
  const exposure = $derived.by(() => {
    const m = new Map<string, number>();
    for (const p of r.positions) { const c = p.inst?.fund_currency || app.quotes[p.symbol || '']?.fundCurrency || p.currency || 'EUR'; m.set(c, (m.get(c) || 0) + p.value); }
    if (r.cash > 1) m.set('EUR', (m.get('EUR') || 0) + r.cash);
    const tot = [...m.values()].reduce((s, v) => s + v, 0) || 1;
    return [...m.entries()].map(([c, v]) => ({ c, f: v / tot })).sort((a, b) => b.f - a.f);
  });
  const types = $derived.by(() => {
    const m = new Map<string, number>();
    for (const p of r.positions) { const ty = /azion|equity|stock/i.test(p.inst?.type || '') ? t('Azioni') : t('ETF'); m.set(ty, (m.get(ty) || 0) + p.value); }
    if (r.cash > 1) m.set(t('Liquidità'), r.cash);
    const tot = [...m.values()].reduce((s, v) => s + v, 0) || 1;
    return [...m.entries()].map(([n, v]) => ({ n, f: v / tot }));
  });
  const top = $derived(items.filter((x) => x.key !== 'cash').sort((a, b) => b.f - a.f)[0]);
</script>

<div class="head">
  <h2>{t('Composizione')}</h2>
  <div class="seg" role="group" aria-label={t('Vista della composizione')}>
    <button aria-pressed={view === 'ring'} onclick={() => setView('ring')}>{t('Grafico')}</button>
    <button aria-pressed={view === 'bar'} onclick={() => setView('bar')}>{t('Barra')}</button>
  </div>
</div>

<div class="main">
<div class="body">
  <div class="viz">
    <svg viewBox="0 0 {W} {H}" width="100%" role="img" aria-label={t('Composizione del portafoglio')}>
      <circle cx={CX} cy={CY} r={R} fill="none" stroke="var(--line)" stroke-width={sw + 8} opacity={k * 0.55} />
      {#each paths as p (p.key)}
        <path d={p.d} fill="none" stroke={p.c} stroke-width={hover === p.key ? sw + 6 : sw} stroke-linecap="butt" stroke-linejoin="round"
          opacity={hover && hover !== p.key ? 0.35 : 1} onpointerenter={() => (hover = p.key)} onpointerleave={() => (hover = null)} role="presentation" />
      {/each}
      <g opacity={Math.max(0, (k - 0.6) / 0.4)} class="center">
        {#if focus}
          <text x={CX} y={CY - 8} text-anchor="middle" class="c1">{num(focus.f * 100, 1)}%</text>
          <text x={CX} y={CY + 14} text-anchor="middle" class="c2">{focus.sym || focus.n}</text>
        {:else}
          <text x={CX} y={CY - 6} text-anchor="middle" class="c1 sm">{money(app.disp(r.value), cur, 0)}</text>
          <text x={CX} y={CY + 16} text-anchor="middle" class="c2">{t('{n} posizioni', { n: r.positions.length })}</text>
        {/if}
      </g>
      <g opacity={Math.max(0, 1 - k * 3)}>
        {#each items as x}
          {#if x.f > 0.08}<text x={CX - L / 2 + (x.s + x.f / 2) * L} y={CY + 30} text-anchor="middle" class="c2">{num(x.f * 100, 0)}%</text>{/if}
        {/each}
      </g>
    </svg>
  </div>
  <ul class="legend">
    {#each items as x (x.key)}
      <li class:on={hover === x.key} onpointerenter={() => (hover = x.key)} onpointerleave={() => (hover = null)}>
        <span class="sw" style="background:{x.c}"></span><span class="n" title={x.n}>{#if x.sym}<b>{x.sym.replace(/\.[A-Z]+$/, '')}</b> {#if x.n !== x.sym}<span class="faint">{x.n}</span>{/if}{:else}{x.n}{/if}</span>
        <span class="p num">{num(x.f * 100, 1)}%</span>
        {#if Object.keys(target).length}{@const tg = x.sym ? target[x.sym] : undefined}<span class="tg num" title={t('Obiettivo')}>{tg != null ? `→ ${num(tg, 0)}%` : ''}</span>{/if}<span class="v num">{money(app.disp(x.v), cur, 0)}</span>
      </li>
    {/each}
  </ul>
</div>

<div class="glance">
  <div class="blk">
    <span class="label">{t('Chi ha reso di più')}</span>
    {#each contrib as c}
      <div class="ctr" title={c.full}><span class="sw" style="background:{c.c}"></span><span class="n">{c.n}</span>
        <div class="tr"><i class={c.g >= 0 ? 'p' : 'm'} style="width:{(Math.abs(c.g) / maxAbs) * 50}%"></i></div>
        <b class="num {tone(c.g)}">{money(app.disp(c.g), cur, 0, true)}</b></div>
    {/each}
    {#if gainTot}<span class="faint small">{t('Guadagno non realizzato totale: {x}', { x: money(app.disp(gainTot), cur, 0, true) })}</span>{/if}
  </div>
  <div class="blk">
    <span class="label">{t('Esposizione valutaria dei fondi')}</span>
    <div class="stack">{#each exposure as e, i}<i style="width:{e.f * 100}%;background:var(--c{(i % 5) + 1})"></i>{/each}</div>
    <div class="kv">{#each exposure as e}<span><b>{e.c}</b> {pct(e.f * 100, 0, false)}</span>{/each}</div>
    <span class="label sp">{t('Tipo di strumento')}</span>
    <div class="kv">{#each types as e}<span><b>{e.n}</b> {pct(e.f * 100, 0, false)}</span>{/each}</div>
    {#if top}<span class="label sp">{t('Titolo più pesante')}</span><span class="small">{top.n} · <b class="num">{pct(top.f * 100, 1, false)}</b>{#if top.f > 0.5} <span class="tag warn">{t('oltre metà del portafoglio')}</span>{/if}</span>{/if}
  </div>
</div>
</div>

<style>
  .head { display: flex; justify-content: space-between; align-items: center; padding: 16px 20px 0; gap: 12px; }
  .body { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; align-items: center; padding: 8px 20px 6px; }
  .viz svg { display: block; max-height: 230px; }
  .center .c1 { font: 680 24px var(--font); fill: var(--text); letter-spacing: -0.02em; }
  .center .c1.sm { font-size: 17px; }
  .c2 { font: 550 12px var(--font); fill: var(--text-3); }
  path { transition: stroke-width 0.15s, opacity 0.15s; cursor: default; }
  .legend { list-style: none; margin: 0; padding: 0; }
  .legend li { display: flex; align-items: center; gap: 9px; padding: 6px 8px; margin: 0 -8px; border-radius: 7px; font-size: 13px; }
  .legend li.on { background: var(--surface-2); }
  .sw { width: 10px; height: 10px; border-radius: 3px; flex: none; }
  .n b { font-weight: 600; margin-right: 4px; }
  .n { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .p { color: var(--text-2); width: 50px; text-align: right; }
  .v { width: 84px; text-align: right; }
  .tg { width: 46px; text-align: right; color: var(--text-3); font-size: 12px; }
  .glance { display: grid; grid-template-columns: 1fr 1fr; border-top: 1px solid var(--line); }
  .blk { padding: 14px 20px 18px; display: grid; gap: 7px; align-content: start; min-width: 0; }
  .blk + .blk { border-left: 1px solid var(--line); }
  .ctr { display: grid; grid-template-columns: 10px minmax(0, 0.8fr) 1fr auto; gap: 8px; align-items: center; font-size: 12.5px; }
  .ctr .n { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ctr b { font-weight: 600; min-width: 62px; text-align: right; }
  .tr { height: 8px; position: relative; background: linear-gradient(90deg, transparent calc(50% - 0.5px), var(--line-2) 0 calc(50% + 0.5px), transparent 0); }
  .tr i { position: absolute; top: 0; height: 100%; border-radius: 3px; }
  .tr i.p { left: 50%; background: var(--gain-line); } .tr i.m { right: 50%; background: var(--loss-line); }
  .stack { display: flex; gap: 2px; height: 8px; border-radius: 99px; overflow: hidden; }
  .stack i { display: block; height: 100%; }
  .kv { display: flex; gap: 14px; flex-wrap: wrap; font-size: 12.5px; color: var(--text-2); }
  .kv b { color: var(--text); font-weight: 600; }
  .sp { margin-top: 6px; }
  .small { font-size: 12.5px; }
  @container (min-width: 900px) {
    .main { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); }
    .body { padding-bottom: 18px; }
    .glance { grid-template-columns: 1fr; border-top: 0; border-left: 1px solid var(--line); }
    .blk + .blk { border-left: 0; border-top: 1px solid var(--line); }
  }
  @container (max-width: 620px) { .body { grid-template-columns: minmax(0, 1fr); } .viz { max-width: 260px; justify-self: center; width: 100%; } .glance { grid-template-columns: minmax(0, 1fr); } .blk + .blk { border-left: 0; border-top: 1px solid var(--line); } }
</style>
