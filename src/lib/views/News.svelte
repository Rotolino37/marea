<script lang="ts">
  import { app } from '../stores/app.svelte';
  import { markets } from '../stores/markets.svelte';
  import { t } from '../i18n/index.svelte';
  import { FEEDS } from '../market/universe';
  import Icon from '../ui/Icon.svelte';
  import { openExternal } from '../ui/external';
  import { untrack } from 'svelte';
  import { translator } from '../translate/index.svelte';
  import { i18n } from '../i18n/index.svelte';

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

  const translating = $derived(app.settings.news_translate === '1');
  let tick = $state(0);
  let trErr = $state('');
  const shown = $derived(list.slice(0, 150));
  $effect(() => {
    if (!translating) return;
    const to = i18n.lang;
    const groups = new Map<string, string[]>();
    for (const n of shown.slice(0, 80)) {
      if (!n.lang || n.lang === to) continue;
      const g = groups.get(n.lang) || [];
      g.push(n.title);
      if (n.summary && n.summary !== n.title) g.push(n.summary);
      groups.set(n.lang, g);
    }
    untrack(async () => {
      trErr = '';
      for (const [from, texts] of groups) {
        try { await translator.translate(texts, from, to); tick++; }
        catch (e) { trErr = t((e as Error).message || String(e)); break; }
      }
    });
  });
  const tr = (text: string, from: string) => { void tick; return translating && from && from !== i18n.lang ? translator.cached(text, from) : undefined; };
  const mb = (n: number) => (n / 1048576).toFixed(0);
</script>

<header class="page">
  <div><h1>{t('Notizie')}</h1><p class="muted">{t('Dalle principali testate finanziarie, in tutte le lingue. Gli articoli si aprono nel browser.')}</p></div>
  <button class="icon-btn" onclick={() => markets.loadNews(true)} aria-label={t('Aggiorna')} title={t('Aggiorna')}><span class="ico" class:spin={markets.newsBusy}><Icon name="refresh" /></span></button>
</header>

<div class="filters">
  <div class="srch"><Icon name="search" size={16} /><input type="search" placeholder={t('Cerca nelle notizie')} bind:value={q} /></div>
  <select bind:value={lang} aria-label={t('Lingua')}><option value="all">{t('Tutte le lingue')}</option>{#each langs as l}<option value={l}>{LANG[l] || l}</option>{/each}</select>
  <button class="trbtn" aria-pressed={translating} onclick={() => app.saveSetting('news_translate', translating ? '0' : '1')} title={t('Traduci titoli e anteprime nella lingua di Marea')}><Icon name="languages" size={16} />{t('Traduci')}</button>
</div>
{#if translating && (translator.downloading || translator.busy || trErr)}
  <p class="trst" class:bad={!!trErr}>
    {#if trErr}{trErr}
    {:else if translator.downloading}{t('Scarico il modello di traduzione: {a} di {b} MB. Serve solo la prima volta.', { a: mb(translator.downloading.done), b: mb(translator.downloading.total) })}
    {:else}{t('Traduzione in corso…')}{/if}
  </p>
{/if}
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
    {#each shown as n (n.id)}
      {@const tt = tr(n.title, n.lang)}
      <button class="card item" onclick={() => openExternal(n.link)}>
        <div class="meta"><b>{n.source}</b>{#if n.lang}<span class="lg" title={tt ? t('Tradotto da {l}', { l: LANG[n.lang] || n.lang }) : ''}>{n.lang.toUpperCase()}{#if tt} → {i18n.lang.toUpperCase()}{/if}</span>{/if}<span class="faint">{ago(n.date)}</span></div>
        <h3 title={tt ? n.title : undefined}>{tt || n.title}</h3>
        {#if n.summary && n.summary !== n.title}<p>{tr(n.summary, n.lang) || n.summary}</p>{/if}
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
  .trbtn { display: inline-flex; align-items: center; gap: 8px; border: 1px solid var(--line-2); background: var(--surface); color: var(--text-2); border-radius: var(--r); padding: 0 14px; min-height: 40px; font-size: 13px; font-weight: 580; cursor: pointer; }
  .trbtn:hover { color: var(--text); }
  .trbtn[aria-pressed='true'] { background: var(--accent-soft); color: var(--accent-2); border-color: transparent; }
  .trst { font-size: 12.5px; color: var(--text-2); margin: -4px 0 12px; }
  .trst.bad { color: var(--loss); }
  .news { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(380px, 100%), 1fr)); gap: 12px; }
  @media screen and (max-width: 760px) { .filters { flex-wrap: wrap; } .filters select { flex: 1 1 0; } .srch { flex: 1 1 100%; } }
  .item { text-align: left; padding: 14px 16px; display: grid; gap: 6px; align-content: start; color: inherit; font: inherit; cursor: pointer; }
  .item:hover { border-color: var(--line-2); background: var(--surface-2); }
  .meta { display: flex; gap: 8px; align-items: center; font-size: 12px; color: var(--text-2); }
  .lg { font-size: 10.5px; font-weight: 700; border: 1px solid var(--line-2); border-radius: 4px; padding: 0 4px; color: var(--text-3); }
  h3 { font-size: 15px; line-height: 1.35; font-weight: 640; }
  .item p { font-size: 13px; color: var(--text-2); line-height: 1.5; display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
  .empty { padding: 28px; text-align: center; }
</style>
