<script lang="ts">
  import type { Consensus } from '../stores/markets.svelte';
  import { t, tk } from '../i18n/index.svelte';
  import { num } from '../core/format';
  let { c }: { c: Consensus | undefined } = $props();
  const LABEL = { strong_buy: tk('Strong Buy'), buy: tk('Buy'), hold: tk('Hold'), sell: tk('Sell') };
</script>

{#if c?.rating}
  <span class="r {c.rating}" title={c.analysts ? t('Media di {n} analisti (1 = Strong Buy, 5 = Sell)', { n: c.analysts }) : ''}>
    <b>{t(LABEL[c.rating])}</b>{#if c.mean}<i class="num">{num(c.mean, 1)}</i>{/if}
  </span>
{:else if c && !c.error && c.fetched}<span class="faint nc" title={t('Nessun analista copre questo titolo')}>{t('Non coperto')}</span>{:else}<span class="faint">–</span>{/if}

<style>
  .nc { font-size: 12px; }
  .r { display: inline-flex; align-items: center; gap: 6px; border-radius: 99px; padding: 2px 9px 2px 9px; font-size: 12px; white-space: nowrap; border: 1px solid transparent; }
  .r b { font-weight: 650; }
  .r i { font-style: normal; opacity: 0.8; }
  .strong_buy { background: color-mix(in oklab, var(--gain-line) 22%, transparent); color: var(--gain); border-color: color-mix(in oklab, var(--gain-line) 40%, transparent); }
  .buy { background: color-mix(in oklab, var(--gain-line) 12%, transparent); color: var(--gain); }
  .hold { background: color-mix(in oklab, oklch(78% 0.15 85) 14%, transparent); color: oklch(70% 0.14 80); }
  .sell { background: color-mix(in oklab, var(--loss-line) 14%, transparent); color: var(--loss); }
</style>
