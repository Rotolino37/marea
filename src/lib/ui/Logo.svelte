<script lang="ts">
  let { size = 28, tile = true }: { size?: number; tile?: boolean } = $props();
</script>

{#if tile}
  <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
    <rect width="64" height="64" rx="15" fill="#0F1F33" />
    <g transform="translate(3.2 3.2) scale(0.9)" fill="none" stroke="#7FE3C4" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="32" cy="32" r="22" stroke-width={size < 30 ? 6 : 4.5} />
      <path d="M16 28 C22 21 26 21 32 28 S42 35 48 28" stroke-width={size < 30 ? 5 : 3.5} />
      {#if size >= 30}<path d="M17 40 C23 33 27 33 32 40 S41 47 47 40" stroke-width="3.5" opacity="0.45" />{/if}
      <path d="M49.2 49.2 L59 59" stroke-width={size < 30 ? 7 : 5} />
    </g>
  </svg>
{:else}
  <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="32" cy="32" r="22" stroke-width="4.5" />
    <path d="M16 28 C22 21 26 21 32 28 S42 35 48 28" stroke-width="3.5" />
    <path d="M17 40 C23 33 27 33 32 40 S41 47 47 40" stroke-width="3.5" opacity="0.45" />
    <path d="M49.2 49.2 L59 59" stroke-width="5" />
  </svg>
{/if}
