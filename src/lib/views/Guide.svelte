<script lang="ts">
  import { kb, SECTION, type Article, type Kb, type Section } from '../assistant/kb';
  import { live, type Block } from '../assistant/facts';
  import { assistant } from '../assistant/index.svelte';
  import { i18n, t } from '../i18n/index.svelte';
  import { app } from '../stores/app.svelte';
  import { isServer, isTauri } from '../platform';
  import Facts from '../ui/assistant/Facts.svelte';
  import Icon from '../ui/Icon.svelte';
  import Markdown from '../ui/Markdown.svelte';

  let { id }: { id?: string } = $props();
  let base = $state<Kb | null>(null);
  let q = $state('');
  let block = $state<Block | null>(null);
  $effect(() => { kb(i18n.lang).then((k) => (base = k)); });
  const shown = (a: Article) => !(a.section === 'server' && isTauri()) && !(a.desktop && isServer());
  const all = $derived((base?.articles ?? []).filter(shown));
  const sections = $derived([...new Set(all.map((a) => a.section))].map((s) => ({ s, list: all.filter((a) => a.section === s) })));
  const cur = $derived(base?.byId.get(id || 'overview') ?? null);
  const hits = $derived(q.trim().length > 1 && base ? base.find(q, 12).map((h) => h.article).filter(shown) : null);
  const i = $derived(cur ? all.findIndex((a) => a.id === cur.id) : -1);
  $effect(() => { const a = cur; block = null; if (a?.live && a.live !== 'news') live(a.live, a.title).then((b) => { if (cur?.id === a.id) block = b; }).catch(() => {}); });
  const go = (x: string) => app.open(`guide/${x}`);
</script>

<div class="guide" class:picked={!!id}>
  <aside>
    <h1>{t('Guida')}</h1>
    <label class="srch"><Icon name="search" size={16} /><input type="search" bind:value={q} placeholder={t('Cerca nella guida')} aria-label={t('Cerca nella guida')} /></label>
    {#if id && !hits}<button class="btn sm index" onclick={() => app.open('guide')}><Icon name="back" size={14} />{t('Indice')}</button>{/if}
    {#if hits}
      <ul>{#each hits as a (a.id)}<li><button class:on={cur?.id === a.id} onclick={() => { q = ''; go(a.id); }}>{a.title}</button></li>{:else}<li class="none">{t('Nessuna voce')}</li>{/each}</ul>
    {:else}
      <nav aria-label={t('Guida')}>{#each sections as x (x.s)}
        <h2>{t(SECTION[x.s as Section])}</h2>
        <ul>{#each x.list as a (a.id)}<li><button class:on={cur?.id === a.id} aria-current={cur?.id === a.id ? 'page' : undefined} onclick={() => go(a.id)}>{a.title}</button></li>{/each}</ul>
      {/each}</nav>
    {/if}
  </aside>
  {#if cur}
    <article>
      <h1>{cur.title}</h1>
      <Markdown text={cur.body} />
      <Facts {block} />
      <div class="acts">
        {#if cur.open}<button class="btn primary" onclick={() => app.open(cur.open!)}>{t('Apri questa sezione')}</button>{/if}
        <button class="btn" onclick={() => { assistant.open = true; assistant.draft = ''; }}><Icon name="chat" size={16} />{t('Chiedi all’assistente')}</button>
      </div>
      {#if cur.see?.length}
        <section class="see"><h2>{t('Voci collegate')}</h2><ul>{#each cur.see as s}{@const a = base!.byId.get(s)}{#if a}<li><button onclick={() => go(s)}>{a.title}</button></li>{/if}{/each}</ul></section>
      {/if}
      <footer>
        {#if all[i - 1]}<button onclick={() => go(all[i - 1].id)}><Icon name="back" size={16} />{all[i - 1].title}</button>{:else}<span></span>{/if}
        {#if all[i + 1]}<button onclick={() => go(all[i + 1].id)}>{all[i + 1].title}<Icon name="arrow" size={16} /></button>{/if}
      </footer>
    </article>
  {/if}
</div>

<style>
  .guide { display: grid; grid-template-columns: 272px minmax(0, 720px); gap: 56px; align-items: start; }
  aside { position: sticky; top: 24px; display: grid; grid-template-rows: auto auto minmax(0, 1fr); gap: 16px; max-height: calc(100dvh - 104px); }
  aside nav, aside > ul { overflow-y: auto; padding-right: 8px; }
  .srch { display: flex; align-items: center; gap: 8px; border: 1px solid var(--line-2); border-radius: var(--r-sm); background: var(--surface); padding: 0 10px; color: var(--text-3); }
  .srch input { flex: 1; min-width: 0; border: 0; background: none; padding: 0; min-height: 34px; box-shadow: none; outline: none; }
  .srch:focus-within { border-color: var(--accent); }
  aside h2 { font-size: 13px; font-weight: 500; color: var(--text-3); margin: 20px 0 4px 10px; }
  aside h2:first-child { margin-top: 0; }
  ul { list-style: none; margin: 0; padding: 0; }
  aside li button { width: 100%; text-align: left; border: 0; background: none; padding: 6px 10px; border-radius: var(--r-sm); color: var(--text-2); }
  aside li button:hover { background: var(--surface-2); color: var(--text); }
  aside li button.on { background: var(--surface-3); color: var(--text); }
  .index { display: none; justify-self: start; }
  .none { padding: 6px 10px; color: var(--text-3); }
  article { display: grid; gap: 20px; padding-top: 4px; }
  article h1 { font-size: 28px; line-height: 36px; }
  article > :global(.md) { font-size: 16px; line-height: 26px; gap: 12px; }
  .acts { display: flex; gap: 8px; flex-wrap: wrap; }
  .see { border-top: 1px solid var(--line); padding-top: 20px; }
  .see h2 { font-size: 14px; margin-bottom: 8px; }
  .see button { border: 0; background: none; padding: 4px 0; color: var(--accent-2); text-decoration: underline; text-underline-offset: 3px; }
  footer { display: flex; justify-content: space-between; gap: 16px; border-top: 1px solid var(--line); padding-top: 16px; }
  footer button { display: inline-flex; gap: 8px; align-items: center; border: 0; background: none; padding: 4px 0; color: var(--text-2); text-align: left; }
  footer button:hover { color: var(--text); }
  @media (max-width: 1000px) { .guide { grid-template-columns: 220px minmax(0, 1fr); gap: 32px; } }
  @media screen and (max-width: 760px) { .guide { grid-template-columns: minmax(0, 1fr); gap: 24px; } aside { position: static; max-height: none; } .guide.picked aside nav { display: none; } .guide:not(.picked) article { display: none; } .index { display: inline-flex; } }
</style>
