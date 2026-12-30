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
  .nc { font-size: 13px; }
  .r { display: inline-flex; align-items: center; gap: 6px; border-radius: 4px; padding: 1px 8px; font-size: 12.5px; white-space: nowrap; }
  .r b { font-weight: 500; }
  .r i { font-style: normal; opacity: 0.85; }
  .strong_buy, .buy { background: var(--gain-soft); color: var(--gain); }
  .hold { background: var(--warn-soft); color: var(--warn); }
  .sell { background: var(--loss-soft); color: var(--loss); }
</style>
