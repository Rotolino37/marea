<script lang="ts">
  import NumberFlow from '@number-flow/svelte';
  import { localeName, money, pct } from '../core/format';
  import { privacy } from '../core/privacy.svelte';
  let { value, cur = 'EUR', d = 2, sign = false, percent = false }: { value: number | null; cur?: string; d?: number; sign?: boolean; percent?: boolean } = $props();
</script>

{#if value == null || !Number.isFinite(value) || (privacy.on && !percent)}{percent ? pct(value, d, sign) : money(value, cur, d, sign)}
{:else}<NumberFlow value={percent ? value / 100 : value} locales={localeName()} willChange={false}
    format={{ style: percent ? 'percent' : 'currency', currency: percent ? undefined : cur, currencyDisplay: percent ? undefined : 'narrowSymbol', minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: 'always' as unknown as boolean, signDisplay: sign ? 'exceptZero' : 'auto' }} />{/if}
