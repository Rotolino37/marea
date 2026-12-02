<script lang="ts">
  import { app } from '../stores/app.svelte';
  import type { PortfolioResult } from '../core/engine';
  import { money, num } from '../core/format';
  import { t } from '../i18n/index.svelte';
  let { result: r }: { result: PortfolioResult } = $props();
  const items = $derived.by(() => {
    const it = r.positions.map((p, i) => ({ n: p.name, v: p.value, c: `var(--c${(i % 5) + 1})` }));
    if (r.cash > 1) it.push({ n: t('Liquidità sul conto'), v: r.cash, c: 'var(--c6)' });
    const tot = it.reduce((s, x) => s + x.v, 0) || 1;
    return it.map((x) => ({ ...x, p: (x.v / tot) * 100 }));
  });
</script>

<div class="bar" role="img" aria-label={t("Composizione del portafoglio")}>
  {#each items as x}<i style="width:{x.p}%;background:{x.c}"></i>{/each}
</div>
<ul>
  {#each items as x}
    <li><span class="sw" style="background:{x.c}"></span><span class="n">{x.n}</span><span class="p num">{num(x.p, 1)}%</span><span class="v num">{money(app.disp(x.v), app.displayCurrency, 0)}</span></li>
  {/each}
</ul>

<style>
  .bar { display: flex; gap: 3px; height: 10px; border-radius: 99px; overflow: hidden; }
  .bar i { display: block; height: 100%; min-width: 3px; }
  ul { list-style: none; margin: 12px 0 0; padding: 0; }
  li { display: flex; align-items: center; gap: 10px; padding: 7px 0; font-size: 13.5px; }
  .sw { width: 10px; height: 10px; border-radius: 3px; flex: none; }
  .n { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .p { color: var(--text-2); width: 52px; text-align: right; }
  .v { width: 96px; text-align: right; }
</style>
