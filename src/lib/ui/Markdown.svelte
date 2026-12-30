<script lang="ts">
  import DOMPurify from 'dompurify';
  import { marked } from 'marked';
  import { openExternal } from './external';
  let { text }: { text: string } = $props();
  const html = $derived(DOMPurify.sanitize(marked.parse(text, { async: false, gfm: true, breaks: true }), {
    ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'ul', 'ol', 'li', 'code', 'pre', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'a', 'sup', 'sub', 'hr'], ALLOWED_ATTR: ['href', 'start'], ALLOWED_URI_REGEXP: /^https:\/\//,
  }));
  function onclick(e: MouseEvent) {
    const a = (e.target as HTMLElement).closest('a');
    if (!a) return;
    e.preventDefault();
    if (a.href.startsWith('https://')) openExternal(a.href);
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="md" {onclick}>{@html html}</div>

<style>
  .md { display: grid; gap: 8px; line-height: 1.55; min-width: 0; overflow-wrap: anywhere; }
  .md :global(p), .md :global(ul), .md :global(ol) { margin: 0; }
  .md :global(ul), .md :global(ol) { padding-left: 20px; display: grid; gap: 4px; }
  .md :global(strong) { font-weight: 600; }
  .md :global(h1), .md :global(h2), .md :global(h3), .md :global(h4) { font-size: 14px; line-height: 20px; margin-top: 4px; }
  .md :global(code) { font: 12.5px/1.5 var(--mono); background: var(--surface-2); border-radius: 4px; padding: 1px 4px; }
  .md :global(pre) { margin: 0; background: var(--surface-2); border-radius: var(--r-sm); padding: 12px; overflow-x: auto; }
  .md :global(pre code) { background: none; padding: 0; }
  .md :global(table) { border-collapse: collapse; font-size: 13px; display: block; overflow-x: auto; }
  .md :global(th), .md :global(td) { text-align: left; padding: 4px 12px 4px 0; border-bottom: 1px solid var(--line); }
  .md :global(blockquote) { margin: 0; padding-left: 12px; color: var(--text-2); }
  .md :global(hr) { border: 0; border-top: 1px solid var(--line); margin: 4px 0; width: 100%; }
</style>
