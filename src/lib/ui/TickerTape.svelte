<script lang="ts">
  import { markets } from '../stores/markets.svelte';
  import { num, pct, tone } from '../core/format';
  let { symbols }: { symbols: string[] } = $props();
  const rows = $derived(symbols.map((s) => markets.quotes[s]).filter((q) => q && q.price));
</script>

{#if rows.length > 3}
  <div class="tape" aria-hidden="true">
    <div class="track">
      {#each [0, 1] as k}
        <div class="seq">
          {#each rows as q (q.symbol + k)}
            <span class="it"><b>{q.symbol}</b><span class="num">{num(q.price, 2)} {q.currency || ''}</span><span class="num {tone(q.pct)}">{pct(q.pct)}</span></span>
          {/each}
        </div>
      {/each}
    </div>
  </div>
{/if}

<style>
  .tape { overflow: hidden; border-block: 1px solid var(--line); background: var(--surface); margin: 0 0 18px; mask-image: linear-gradient(90deg, transparent, #000 4%, #000 96%, transparent); }
  .track { display: flex; width: max-content; animation: run 80s linear infinite; }
  .tape:hover .track { animation-play-state: paused; }
  .seq { display: flex; }
  .it { display: inline-flex; gap: 8px; align-items: baseline; padding: 9px 18px; font-size: 13px; white-space: nowrap; border-right: 1px solid var(--line); }
  .it b { font-weight: 650; }
  @keyframes run { to { transform: translateX(-50%); } }
  @media (prefers-reduced-motion: reduce) { .track { animation: none; } .tape { overflow-x: auto; } }
</style>
