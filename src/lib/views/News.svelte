<script lang="ts">
  import { app } from '../stores/app.svelte';
  import { markets } from '../stores/markets.svelte';
  import { t } from '../i18n/index.svelte';
  import { FEEDS } from '../market/universe';
  import Icon from '../ui/Icon.svelte';
  import { openExternal } from '../ui/external';
  import { untrack } from 'svelte';

  let source = $state<string>('all');
  let lang = $state<string>('all');
  let q = $state('');
  $effect(() => { untrack(() => markets.loadNews()); const i = setInterval(() => { if (!document.hidden) markets.loadNews(); }, 10 * 60_000); return () => clearInterval(i); });

  const sources = $derived([...new Map(markets.news.map((n) => [n.sourceId, n.source])).entries()]);
  const langs = $derived([...new Set(markets.news.map((n) => n.lang).filter(Boolean))].sort());
  const list = $derived(markets.news.filter((n) => (source === 'all' || n.sourceId === source) && (lang === 'all' || n.lang === lang) && (!q || (n.title + ' ' + n.summary).toLowerCase().includes(q.toLowerCase()))));
  const ago = (ms: number) => {
    const m = Math.round((Date.now() - ms) / 60_000);
    if (m < 60) return t('{n} min fa', { n: Math.max(1, m) });
    const h = Math.round(m / 60);
    if (h < 24) return t('{n} h fa', { n: h });
    return new Date(ms).toLocaleDateString();
  };
  const failed = $derived(Object.keys(markets.feedErrors).map((id) => FEEDS.find((f) => f.id === id)?.name || id));
  const LANG: Record<string, string> = { en: 'English', it: 'Italiano', de: 'Deutsch', fr: 'Français', es: 'Español' };
  void app;
</script>

<header class="page">
  <div><h1>{t('Notizie')}</h1><p class="muted">{t('Dalle principali testate finanziarie, in tutte le lingue. Gli articoli si aprono nel browser.')}</p></div>
  <button class="icon-btn" onclick={() => markets.loadNews(true)} aria-label={t('Aggiorna')} title={t('Aggiorna')}><span class="ico" class:spin={markets.newsBusy}><Icon name="refresh" /></span></button>
</header>

<div class="filters">
  <div class="srch"><Icon name="search" size={16} /><input type="search" placeholder={t('Cerca nelle notizie')} bind:value={q} /></div>
  <select bind:value={lang} aria-label={t('Lingua')}><option value="all">{t('Tutte le lingue')}</option>{#each langs as l}<option value={l}>{LANG[l] || l}</option>{/each}</select>
</div>
<div class="chips">
  <button class="chip" class:on={source === 'all'} onclick={() => (source = 'all')}>{t('Tutte le fonti')}</button>
  {#each sources as [id, name] (id)}<button class="chip" class:on={source === id} onclick={() => (source = id)}>{name}</button>{/each}
</div>
{#if failed.length}<p class="faint small">{t('Non raggiungibili ora: {x}', { x: failed.join(', ') })}</p>{/if}

{#if markets.newsBusy && !markets.news.length}
  <p class="muted">{t('Carico le notizie…')}</p>
{:else if !list.length}
  <section class="card empty"><p class="muted">{t('Nessuna notizia.')}</p></section>
{:else}
  <div class="news">
    {#each list.slice(0, 150) as n (n.id)}
      <button class="card item" onclick={() => openExternal(n.link)}>
        <div class="meta"><b>{n.source}</b>{#if n.lang}<span class="lg">{n.lang.toUpperCase()}</span>{/if}<span class="faint">{ago(n.date)}</span></div>
        <h3>{n.title}</h3>
        {#if n.summary && n.summary !== n.title}<p>{n.summary}</p>{/if}
      </button>
    {/each}
  </div>
{/if}

<style>
  .page { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; margin-bottom: 16px; }
  .page p { margin-top: 4px; font-size: 13.5px; }
  .ico { display: grid; place-items: center; }
  .spin { animation: spin 0.9s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .filters { display: flex; gap: 10px; margin-bottom: 12px; }
  .srch { flex: 1; display: flex; gap: 10px; align-items: center; border: 1px solid var(--line-2); background: var(--surface); border-radius: var(--r); padding: 0 12px; min-height: 40px; color: var(--text-3); }
  .srch:focus-within { border-color: var(--accent); }
  .srch input { flex: 1; border: 0; background: transparent; padding: 0; outline: none; box-shadow: none; }
  .chips { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 14px; }
  .chip { border: 1px solid var(--line-2); background: var(--surface); color: var(--text-2); border-radius: var(--r-sm); min-height: 30px; padding: 0 11px; font-size: 12.5px; font-weight: 550; cursor: pointer; }
  .chip.on { background: var(--text); color: var(--bg); border-color: var(--text); }
  .small { font-size: 12.5px; margin-bottom: 10px; }
  .news { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(380px, 100%), 1fr)); gap: 12px; }
  @media screen and (max-width: 760px) { .filters { flex-wrap: wrap; } .filters select { flex: 1 1 100%; } .srch { flex: 1 1 100%; } }
  .item { text-align: left; padding: 14px 16px; display: grid; gap: 6px; align-content: start; color: inherit; font: inherit; cursor: pointer; }
  .item:hover { border-color: var(--line-2); background: var(--surface-2); }
  .meta { display: flex; gap: 8px; align-items: center; font-size: 12px; color: var(--text-2); }
  .lg { font-size: 10.5px; font-weight: 700; border: 1px solid var(--line-2); border-radius: 4px; padding: 0 4px; color: var(--text-3); }
  h3 { font-size: 15px; line-height: 1.35; font-weight: 640; }
  .item p { font-size: 13px; color: var(--text-2); line-height: 1.5; display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
  .empty { padding: 28px; text-align: center; }
</style>
