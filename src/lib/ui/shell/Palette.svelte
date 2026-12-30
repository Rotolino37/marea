<script lang="ts">
  import { Command, Dialog } from 'bits-ui';
  import { t } from '../../i18n/index.svelte';
  import { app } from '../../stores/app.svelte';
  import { markets } from '../../stores/markets.svelte';
  import { assistant } from '../../assistant/index.svelte';
  import { kb, type Article } from '../../assistant/kb';
  import { privacy } from '../../core/privacy.svelte';
  import { parseNav } from '../../core/nav';
  import { norm } from '../../core/parse';
  import { pct, tone } from '../../core/format';
  import { NAV_ITEMS } from '../navItems';
  import Icon from '../Icon.svelte';

  let { ontheme }: { ontheme: () => void } = $props();
  let q = $state('');
  let docs = $state<Article[]>([]);
  $effect(() => { if (!app.paletteOpen) q = ''; });
  $effect(() => { const s = q.trim(); if (s.length < 3) { docs = []; return; } kb().then((k) => { if (s === q.trim()) docs = k.find(s, 4).map((h) => h.article); }); });

  interface Item { id: string; label: string; icon: string; keys?: string; run: () => void }
  const go = (r: string) => () => app.open(r);
  const sections = $derived<Item[]>([
    ...parseNav(app.settings.nav).order.map((id) => ({ id, label: t(NAV_ITEMS[id].label), icon: NAV_ITEMS[id].icon, run: go(id) })),
    { id: 'guide', label: t('Guida'), icon: 'guide', run: go('guide') }, { id: 'settings', label: t('Impostazioni'), icon: 'gear', run: go('settings') },
  ]);
  const commands = $derived<Item[]>([
    { id: 'import', label: t('Importa movimenti'), icon: 'upload', run: go('import') },
    { id: 'ask', label: t('Apri l’assistente'), icon: 'chat', keys: 'Ctrl J', run: () => assistant.show() },
    { id: 'refresh', label: t('Aggiorna quotazioni'), icon: 'refresh', keys: 'Alt R', run: () => app.refreshMarket(true) },
    { id: 'hide', label: privacy.on ? t('Mostra gli importi') : t('Nascondi gli importi'), icon: 'eye', keys: 'Alt H', run: () => privacy.toggle() },
    { id: 'theme', label: t('Cambia tema'), icon: 'moon', run: ontheme },
    { id: 'sell', label: t('Simula una vendita'), icon: 'calc', run: go('analysis/sell') }, { id: 'reb', label: t('Ribilanciamento'), icon: 'tune', run: go('analysis/rebalance') },
    { id: 'risk', label: t('Rischio'), icon: 'risk', run: go('analysis/risk') }, { id: 'expo', label: t('Esposizione'), icon: 'globe', run: go('analysis/exposure') },
    { id: 'ai', label: t('Collega un modello AI'), icon: 'key', run: go('settings/assistant') }, { id: 'tour', label: t('Visita guidata'), icon: 'help', run: () => (app.tourOpen = true) },
    ...(app.protected ? [{ id: 'lock', label: t('Blocca Marea'), icon: 'lock', run: () => app.lock() }] : []),
  ]);
  const has = (s: string) => { const n = norm(q); return !n || n.split(' ').every((w) => norm(s).includes(w)); };
  const secs = $derived(sections.filter((x) => has(x.label)));
  const cmds = $derived(commands.filter((x) => has(x.label)));
  const pos = $derived(app.result.positions.filter((p) => has(`${p.name} ${p.symbol ?? ''} ${p.inst?.isin ?? ''}`)).slice(0, q ? 6 : 4));
  const watch = $derived(q ? markets.watchlist.filter((w) => has(`${w.name} ${w.symbol}`)).slice(0, 4) : []);
  const question = $derived(/\?\s*$/.test(q) || (q.trim().split(/\s+/).length > 2 && !pos.length && !secs.length && !cmds.length));
  const pick = (f: () => void) => () => { app.paletteOpen = false; f(); };
</script>

{#snippet row(x: Item)}
  <Command.Item class="pal-row" value={x.id} onSelect={pick(x.run)}><Icon name={x.icon} size={16} /><span>{x.label}</span>{#if x.keys}<kbd>{x.keys}</kbd>{/if}</Command.Item>
{/snippet}

{#snippet askRow()}
  <Command.Group><Command.GroupItems>
    <Command.Item class="pal-row" value="ask-q" onSelect={pick(() => assistant.show(q))}><Icon name="chat" size={16} /><span>{t('Chiedi all’assistente: {q}', { q })}</span></Command.Item>
  </Command.GroupItems></Command.Group>
{/snippet}

<Dialog.Root bind:open={app.paletteOpen}>
  <Dialog.Portal>
    <Dialog.Overlay class="pal-bg" />
    <Dialog.Content class="pal" aria-label={t('Cerca')} onOpenAutoFocus={(e) => { e.preventDefault(); document.getElementById('pal-q')?.focus(); }}>
      <Dialog.Title class="sr">{t('Cerca')}</Dialog.Title>
      <Command.Root shouldFilter={false} loop label={t('Cerca')}>
        <div class="pal-in"><Icon name="search" size={18} /><Command.Input id="pal-q" bind:value={q} placeholder={t('Titolo, sezione, comando o domanda')} /><kbd>Esc</kbd></div>
        <Command.List class="pal-list">
          <Command.Viewport>
            {#if question}{@render askRow()}{/if}
            {#if pos.length}<Command.Group><Command.GroupHeading class="pal-h">{t('Titoli')}</Command.GroupHeading><Command.GroupItems>
              {#each pos as p (p.key)}<Command.Item class="pal-row" value={`p-${p.key}`} onSelect={pick(go(`asset/${p.key}`))}><Icon name="line" size={16} /><span>{p.name}</span><em>{p.symbol ?? ''}</em><b class="num {tone(p.gainPct)}">{pct(p.gainPct, 1)}</b></Command.Item>{/each}
              {#each watch as w (w.symbol)}<Command.Item class="pal-row" value={`w-${w.symbol}`} onSelect={pick(() => markets.openSheet(w.symbol, w.name, w.kind))}><Icon name="star" size={16} /><span>{w.name}</span><em>{w.symbol}</em></Command.Item>{/each}
            </Command.GroupItems></Command.Group>{/if}
            {#if secs.length}<Command.Group><Command.GroupHeading class="pal-h">{t('Sezioni')}</Command.GroupHeading><Command.GroupItems>{#each secs as x (x.id)}{@render row(x)}{/each}</Command.GroupItems></Command.Group>{/if}
            {#if cmds.length}<Command.Group><Command.GroupHeading class="pal-h">{t('Comandi')}</Command.GroupHeading><Command.GroupItems>{#each cmds as x (x.id)}{@render row(x)}{/each}</Command.GroupItems></Command.Group>{/if}
            {#if docs.length}<Command.Group><Command.GroupHeading class="pal-h">{t('Guida')}</Command.GroupHeading><Command.GroupItems>
              {#each docs as d (d.id)}<Command.Item class="pal-row" value={`d-${d.id}`} onSelect={pick(go(`guide/${d.id}`))}><Icon name="guide" size={16} /><span>{d.title}</span></Command.Item>{/each}
            </Command.GroupItems></Command.Group>{/if}
            {#if !question && q.trim().length > 2}{@render askRow()}{/if}
          </Command.Viewport>
        </Command.List>
      </Command.Root>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>

<style>
  :global(.pal-bg) { position: fixed; inset: 0; background: oklch(15% 0.01 230 / 0.5); z-index: 90; animation: fade 0.14s ease; }
  :global(.pal) { position: fixed; z-index: 91; top: 12vh; left: 50%; width: min(620px, calc(100vw - 24px)); transform: translateX(-50%); background: var(--surface); border: 1px solid var(--line-2); border-radius: var(--r-lg); box-shadow: var(--shadow); overflow: hidden; outline: none; }
  .pal-in { display: flex; align-items: center; gap: 12px; padding: 0 16px; height: 52px; border-bottom: 1px solid var(--line); color: var(--text-3); }
  .pal-in :global(input) { flex: 1; min-width: 0; border: 0; background: transparent; padding: 0; font-size: 16px; color: var(--text); outline: none; box-shadow: none; }
  :global(.pal-list) { max-height: min(56vh, 480px); overflow-y: auto; padding: 8px; }
  :global(.pal-h) { font-size: 12.5px; color: var(--text-3); padding: 12px 8px 4px; }
  :global(.pal-row) { display: flex; align-items: center; gap: 12px; min-height: 36px; padding: 0 8px; border-radius: var(--r-sm); cursor: pointer; color: var(--text-2); font-size: 14px; }
  :global(.pal-row span) { color: var(--text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  :global(.pal-row em) { font-style: normal; font-size: 13px; color: var(--text-3); }
  :global(.pal-row b), :global(.pal-row kbd) { margin-left: auto; font-weight: 500; }
  :global(.pal-row[data-selected]) { background: var(--surface-2); }
</style>
