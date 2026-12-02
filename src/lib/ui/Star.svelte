<script lang="ts">
  import { markets, type WatchItem } from '../stores/markets.svelte';
  import { t } from '../i18n/index.svelte';
  import Icon from './Icon.svelte';
  let { item, size = 16 }: { item: WatchItem; size?: number } = $props();
  const on = $derived(markets.watched(item.symbol));
</script>

<button class="star" class:on aria-pressed={on} aria-label={on ? t('Togli dalla watchlist') : t('Aggiungi alla watchlist')} title={on ? t('Togli dalla watchlist') : t('Aggiungi alla watchlist')}
  onclick={(e) => { e.stopPropagation(); e.preventDefault(); markets.toggleWatch(item); }}><Icon name={on ? 'starfill' : 'star'} {size} /></button>

<style>
  .star { border: 0; background: transparent; color: var(--text-3); width: 30px; height: 30px; display: inline-grid; place-items: center; border-radius: var(--r-sm); cursor: pointer; flex: none; }
  .star:hover { background: var(--surface-2); color: var(--text); }
  .star.on { color: oklch(78% 0.15 85); }
</style>
