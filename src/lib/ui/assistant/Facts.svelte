<script lang="ts">
  import type { Block } from '../../assistant/facts';
  import type { Ranked } from '../../core/newsrank';
  import { t } from '../../i18n/index.svelte';
  import { app } from '../../stores/app.svelte';
  import { openExternal } from '../external';
  let { block = null, news = [] }: { block?: Block | null; news?: Ranked[] } = $props();
  const when = (ms: number) => { const h = Math.round((Date.now() - ms) / 3600_000); return h < 1 ? t('meno di un’ora fa') : h < 24 ? t('{n} h fa', { n: h }) : new Date(ms).toLocaleDateString(); };
</script>

{#if block && (block.rows.length || block.note)}
  <section class="facts">
    <h4>{block.title}</h4>
    {#if block.rows.length}
      <dl>{#each block.rows as r}
        <div>{#if r.route}<dt><button onclick={() => app.open(r.route!)}>{r.label}</button></dt>{:else}<dt>{r.label}</dt>{/if}<dd class="num {r.tone ?? ''}">{r.value}</dd></div>
      {/each}</dl>
    {/if}
    {#if block.note}<p>{block.note}</p>{/if}
  </section>
{/if}
{#if news.length}
  <ol class="src">{#each news as n}
    <li><button onclick={() => openExternal(n.story.link)}>{n.story.title}</button><span>{n.story.source}{n.others.length ? ` +${n.others.length}` : ''} · {when(n.story.date)}{n.hits.length ? ` · ${[...new Set(n.hits.map((h) => h.label))].slice(0, 2).join(', ')}` : ''}</span></li>
  {/each}</ol>
{/if}

<style>
  .facts { border: 1px solid var(--line); border-radius: var(--r); padding: 12px; display: grid; gap: 8px; }
  h4 { margin: 0; font-size: 13px; font-weight: 600; }
  dl { margin: 0; display: grid; }
  dl > div { display: flex; justify-content: space-between; gap: 16px; padding: 4px 0; font-size: 13px; border-bottom: 1px solid var(--line); }
  dl > div:last-child { border-bottom: 0; }
  dt { color: var(--text-2); min-width: 0; }
  dt button { border: 0; background: none; padding: 0; text-align: left; color: inherit; text-decoration: underline; text-underline-offset: 3px; text-decoration-color: var(--line-2); }
  dt button:hover { color: var(--text); }
  dd { margin: 0; text-align: right; font-weight: 500; }
  dd.warn { color: var(--warn); }
  p { font-size: 13px; color: var(--text-2); }
  .src { margin: 0; padding-left: 20px; display: grid; gap: 8px; font-size: 13px; }
  .src button { display: inline; border: 0; background: none; padding: 0; text-align: left; font-weight: 500; }
  .src button:hover { text-decoration: underline; text-underline-offset: 3px; }
  .src span { display: block; color: var(--text-3); font-size: 12.5px; }
</style>
