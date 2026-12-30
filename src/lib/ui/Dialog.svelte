<script lang="ts">
  import { t } from '../i18n/index.svelte';
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  let { open = $bindable(false), title, wide = false, xl = false, flush = false, children, footer }: { open?: boolean; title: string; wide?: boolean; xl?: boolean; flush?: boolean; children: Snippet; footer?: Snippet } = $props();
  let el: HTMLDialogElement | undefined = $state();
  $effect(() => {
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  });
</script>

<dialog bind:this={el} class:wide class:xl onclose={() => (open = false)} onclick={(e) => { if (e.target === el) open = false; }} aria-labelledby="dlg-t">
  {#if open}
    <header><h2 id="dlg-t">{title}</h2><button class="icon-btn" onclick={() => (open = false)} aria-label={t("Chiudi")}><Icon name="x" /></button></header>
    <div class="body" class:flush>{@render children()}</div>
    {#if footer}<footer>{@render footer()}</footer>{/if}
  {/if}
</dialog>

<style>
  dialog { border: 1px solid var(--line-2); border-radius: var(--r-lg); background: var(--surface); color: var(--text); padding: 0; width: min(620px, calc(100vw - 32px)); max-height: calc(100dvh - 48px); box-shadow: var(--shadow); }
  dialog.wide { width: min(880px, calc(100vw - 32px)); }
  dialog.xl { width: min(1080px, calc(100vw - 32px)); }
  dialog[open] { animation: rise 0.25s var(--ease); }
  dialog::backdrop { background: oklch(14% 0.02 230 / 0.6); }
  header { display: flex; align-items: center; justify-content: space-between; padding: 16px 20px; border-bottom: 1px solid var(--line); position: sticky; top: 0; background: var(--surface); z-index: 2; }
  .body { padding: 20px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .body.flush { padding: 0 !important; display: block; }
  @media screen and (max-width: 560px) { dialog, dialog.wide, dialog.xl { width: calc(100vw - 16px); max-width: none; max-height: calc(100dvh - 16px); } header { padding: 12px 14px; } .body { padding: 16px 14px; } footer { padding: 12px 14px; flex-wrap: wrap; } }
  footer { display: flex; justify-content: flex-end; gap: 10px; padding: 14px 20px; border-top: 1px solid var(--line); position: sticky; bottom: 0; background: var(--surface); }
</style>
