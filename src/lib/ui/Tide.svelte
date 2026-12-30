<script lang="ts">
  let { value, ticks = 17, label = '' }: { value: number | null; ticks?: number; label?: string } = $props();
  const at = $derived(value == null ? null : Math.min(1, Math.max(0, value)));
</script>

<div class="tide" role="img" aria-label={label}>
  {#each Array(ticks) as _, i}<i class:major={i % 4 === 0} class:wet={at != null && i / (ticks - 1) <= at}></i>{/each}
  {#if at != null}<b style:left="{at * 100}%"></b>{/if}
</div>

<style>
  .tide { position: relative; display: flex; justify-content: space-between; align-items: flex-end; height: 12px; }
  i { width: 1px; height: 5px; background: var(--line-2); }
  i.major { height: 9px; }
  i.wet { background: var(--accent); }
  b { position: absolute; bottom: 0; width: 2px; height: 12px; margin-left: -1px; background: var(--accent); }
</style>
