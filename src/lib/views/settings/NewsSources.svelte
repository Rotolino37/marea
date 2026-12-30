<script lang="ts">
  import { t } from '../../i18n/index.svelte';
  import { FEEDS } from '../../market/universe';
  import { isServer } from '../../platform';
  import { access } from '../../stores/access.svelte';
  import { app } from '../../stores/app.svelte';
  import { markets } from '../../stores/markets.svelte';
  import Icon from '../../ui/Icon.svelte';

  type Extra = { name: string; url: string };
  const off = $derived(new Set((app.settings.news_off || '').split(',').filter(Boolean)));
  const extra = $derived.by<Extra[]>(() => { try { return JSON.parse(app.settings.news_extra || '[]'); } catch { return []; } });
  let name = $state('');
  let url = $state('');
  const valid = $derived(!!name.trim() && /^https:\/\/[^\s/]+\.[^\s]+$/i.test(url.trim()) && !extra.some((x) => x.url === url.trim()));

  async function toggle(id: string) {
    const next = new Set(off);
    if (next.has(id)) next.delete(id); else next.add(id);
    await app.saveSetting('news_off', [...next].join(','));
    markets.loadNews(true);
  }
  async function save(l: Extra[]) { await app.saveSetting('news_extra', JSON.stringify(l)); markets.loadNews(true); }
  async function add() { if (!valid) return; await save([...extra, { name: name.trim(), url: url.trim() }]); name = ''; url = ''; }
</script>

<section>
  <h3>{t('Fonti')}</h3>
  <ul>
    {#each FEEDS as f (f.id)}<li><label class="check"><input type="checkbox" checked={!off.has(f.id)} onchange={() => toggle(f.id)} /><span>{f.name}</span></label>{#if markets.feedErrors[f.id] && !off.has(f.id)}<span class="tag warn">{t('Non raggiungibile')}</span>{/if}</li>{/each}
    {#each extra as x, i (x.url)}<li><span class="own" title={x.url}>{x.name}</span>{#if markets.feedErrors['x' + i]}<span class="tag warn">{t('Non raggiungibile')}</span>{/if}<button class="icon-btn" aria-label={t('Rimuovi {x}', { x: x.name })} onclick={() => save(extra.filter((_, k) => k !== i))}><Icon name="x" size={16} /></button></li>{/each}
  </ul>
  {#if !isServer() || access.status?.allowCustomFeeds}
    <form onsubmit={(e) => { e.preventDefault(); add(); }}>
      <div class="field"><label for="ns-n">{t('Nome')}</label><input id="ns-n" type="text" bind:value={name} /></div>
      <div class="field"><label for="ns-u">{t('Indirizzo RSS')}</label><input id="ns-u" type="url" bind:value={url} placeholder="https://" spellcheck="false" /></div>
      <button class="btn" disabled={!valid}>{t('Aggiungi')}</button>
    </form>
  {/if}
</section>

<style>
  ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 24px; }
  li { display: flex; align-items: center; gap: 8px; min-height: 40px; border-bottom: 1px solid var(--line); }
  .check, .own { flex: 1; min-width: 0; } .own { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  form { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr) auto; gap: 12px; align-items: end; }
  @media screen and (max-width: 560px) { ul, form { grid-template-columns: minmax(0, 1fr); } }
</style>
