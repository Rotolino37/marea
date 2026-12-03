<script lang="ts">
  import { mtable } from '../ui/mtable';
  import { markets, type WatchItem } from '../stores/markets.svelte';
  import { t, tk } from '../i18n/index.svelte';
  import { bigMoney, money, num, pct, tone } from '../core/format';
  import { searchSymbols } from '../market/service';
  import type { SearchHit } from '../market/yahoo';
  import Icon from '../ui/Icon.svelte';
  import Star from '../ui/Star.svelte';
  import Rating from '../ui/Rating.svelte';
  import Sparkline from '../ui/Sparkline.svelte';
  import { untrack } from 'svelte';

  const items = $derived(markets.watchlist);
  $effect(() => {
    const syms = items.map((w) => w.symbol);
    untrack(() => { markets.loadQuotes(syms); markets.loadConsensus(items.filter((w) => w.kind === 'stock').map((w) => w.symbol)); markets.loadNews(); });
  });
  $effect(() => { const i = setInterval(() => { if (!document.hidden) markets.loadQuotes(markets.watchlist.map((w) => w.symbol)); }, 60_000); return () => clearInterval(i); });

  let query = $state('');
  let hits = $state<SearchHit[]>([]);
  let searching = $state(false);
  async function search() {
    if (query.trim().length < 2) return;
    searching = true;
    try { hits = (await searchSymbols(query.trim())).slice(0, 8); } catch { hits = []; } finally { searching = false; }
  }
  const kindOf = (type: string): WatchItem['kind'] => (/FUTURE/i.test(type) ? 'commodity' : /ETF|FUND/i.test(type) ? 'fund' : 'stock');
  const KIND = { stock: tk('Azione'), commodity: tk('Materia prima'), fund: tk('ETF o fondo') };
</script>

<header class="page">
  <div><h1>{t('Watchlist')}</h1><p class="muted">{t('Gli strumenti che vuoi tenere d’occhio, anche se non li possiedi.')}</p></div>
</header>

<div class="srch">
  <Icon name="search" size={16} />
  <input type="search" placeholder={t('Aggiungi: ticker, ISIN o nome')} bind:value={query} onkeydown={(e) => e.key === 'Enter' && search()} />
  <button class="btn sm" onclick={search} disabled={searching}>{searching ? t('Cerco…') : t('Cerca')}</button>
</div>
{#if hits.length}
  <section class="card hits">
    {#each hits as h (h.symbol)}
      <div class="hit"><Star item={{ symbol: h.symbol, name: h.name, kind: kindOf(h.type) }} /><b>{h.symbol}</b><span class="nm">{h.name}</span><span class="faint">{h.exchange} · {h.type}</span></div>
    {/each}
  </section>
{/if}

{#if !items.length}
  <section class="card empty"><Icon name="star" size={26} /><p class="muted">{t('La watchlist è vuota. Cerca uno strumento qui sopra o usa la stella in Mercati.')}</p></section>
{:else}
  <section class="card"><div class="tbl-wrap"><table class="tbl" use:mtable>
    <thead><tr><th></th><th>{t('Strumento')}</th><th>{t('Tipo')}</th><th>{t('Consenso analisti')}</th><th>{t('Ultimo mese')}</th><th class="n">{t('Prezzo')}</th><th class="n">{t('Oggi')}</th><th class="n">{t('Notizie')}</th></tr></thead>
    <tbody>
      {#each items as w (w.symbol)}
        {@const q = markets.quotes[w.symbol]}
        {@const c = markets.consensus[w.symbol]}
        <tr class="click" onclick={() => markets.openSheet(w.symbol, w.name, w.kind)}><td class="st"><Star item={w} /></td>
          <td><b>{w.name || w.symbol}</b><span class="sub">{w.symbol}</span></td>
          <td class="muted">{t(KIND[w.kind])}</td>
          <td>{#if w.kind === 'stock'}<Rating {c} />{#if c?.marketCap}<span class="sub">{t('Cap.')} {bigMoney(c.marketCap)}</span>{/if}{:else}<span class="faint">–</span>{/if}</td>
          <td>{#if q?.spark?.length}<Sparkline values={q.spark} width={120} height={32} />{/if}</td>
          <td class="n num">{q ? (q.currency ? money(q.price, q.currency) : num(q.price, 2)) : '–'}</td>
          <td class="n num {tone(q?.pct)}">{q ? pct(q.pct) : '–'}</td>
          <td class="n num">{w.kind === 'stock' ? markets.mentions(w.symbol) || '–' : '–'}</td></tr>
      {/each}
    </tbody>
  </table></div></section>
{/if}

<style>
  .page { margin-bottom: 16px; }
  .page p { margin-top: 4px; font-size: 13.5px; }
  .srch { display: flex; gap: 10px; align-items: center; border: 1px solid var(--line-2); background: var(--surface); border-radius: var(--r); padding: 0 6px 0 12px; min-height: 42px; color: var(--text-3); margin-bottom: 16px; }
  .srch:focus-within { border-color: var(--accent); }
  .srch input { flex: 1; min-width: 0; border: 0; background: transparent; min-height: 40px; padding: 0; outline: none; box-shadow: none; }
  @media screen and (max-width: 560px) { .hit { grid-template-columns: auto auto minmax(0, 1fr); } .hit > :nth-child(4) { display: none; } }
  .hits { padding: 6px 12px; margin-bottom: 16px; }
  .hit { display: grid; grid-template-columns: auto 100px minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 6px 0; border-bottom: 1px solid var(--line); font-size: 13.5px; }
  .hit:last-child { border-bottom: 0; }
  .hit .nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .empty { display: grid; justify-items: center; gap: 10px; padding: 40px; color: var(--text-3); text-align: center; }
  .st { width: 36px; padding-right: 0; }
  .sub { display: block; font-size: 12px; color: var(--text-3); margin-top: 2px; }
  .n { text-align: right; }
  td { vertical-align: middle; }
</style>
