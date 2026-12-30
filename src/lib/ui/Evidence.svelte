<script lang="ts">
  import type { Signal } from '../core/evidence';
  import { t } from '../i18n/index.svelte';
  import Icon from './Icon.svelte';
  let { signals, limit = 9 }: { signals: Signal[]; limit?: number } = $props();
  function label(s: Signal): string {
    const ok = s.state === 'ok';
    switch (s.key) {
      case 'prices': return t('prezzi {a}/{b}', { a: s.a ?? 0, b: s.b ?? 0 });
      case 'isin': return ok ? t('ISIN') : t('ISIN diverso');
      case 'name': return t('nome {x}%', { x: s.a ?? 0 });
      case 'policy': return ok ? (s.a === 'acc' ? t('accumulazione') : t('distribuzione')) : s.a === 'acc' ? t('è ad accumulazione') : t('è a distribuzione');
      case 'hedge': return ok ? t('cambio coperto') : t('copertura del cambio diversa');
      case 'currency': return ok ? String(s.a) : t('valuta {x}', { x: s.a ?? '' });
      case 'exchange': return ok ? t('borsa') : t('altra borsa');
      case 'volume': return t('volume insufficiente');
      case 'age': return t('non ancora quotato');
      case 'ter': return ok ? t('TER') : t('TER {x}%', { x: s.a ?? '' });
    }
  }
  const list = $derived([...signals].sort((a, b) => Number(a.state === 'ok') - Number(b.state === 'ok') || Math.abs(b.weight) - Math.abs(a.weight)).slice(0, limit));
</script>

<span class="ev">{#each list as s (s.key)}<span class={s.state}><Icon name={s.state === 'ok' ? 'check' : 'x'} size={13} stroke={2} />{label(s)}</span>{/each}</span>

<style>
  .ev { display: flex; flex-wrap: wrap; gap: 2px 12px; font-size: 12.5px; }
  .ev > span { display: inline-flex; align-items: center; gap: 4px; color: var(--text-2); white-space: nowrap; }
  .ok :global(svg) { color: var(--gain); }
  .bad { color: var(--loss) !important; }
</style>
