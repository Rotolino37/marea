<script lang="ts">
  import { monotonePath } from '../core/smooth';
  let { values, width = 96, height = 30 }: { values: number[]; width?: number; height?: number } = $props();
  const d = $derived.by(() => {
    if (values.length < 2) return '';
    const lo = Math.min(...values), hi = Math.max(...values), r = hi - lo || 1;
    return monotonePath(values.map((v, i) => [(i / (values.length - 1)) * (width - 4) + 2, (1 - (v - lo) / r) * (height - 6) + 3]));
  });
  const up = $derived(values.length > 1 && values[values.length - 1] >= values[0]);
</script>

<svg {width} {height} viewBox="0 0 {width} {height}" aria-hidden="true" style="display:block">
  {#if d}<path {d} fill="none" stroke={up ? 'var(--gain-line)' : 'var(--loss-line)'} stroke-width="1.6" stroke-linecap="round" />{/if}
</svg>
