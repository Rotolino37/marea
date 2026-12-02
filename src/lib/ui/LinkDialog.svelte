<script lang="ts">
  import { t } from '../i18n/index.svelte';
  import { app } from '../stores/app.svelte';
  import { money } from '../core/format';
  import { EXCHANGES, exchangeByCode, exchangeOfSymbol } from '../core/markets';
  import type { Quote } from '../core/types';
  import { linkAlias } from '../data/repo';
  import { getQuote, searchSymbols } from '../market/service';
  import type { SearchHit } from '../market/yahoo';
  import Dialog from './Dialog.svelte';
  import Icon from './Icon.svelte';

  let { open = $bindable(false), alias, isin = null, exchangeCode = null, onlinked }:
    { open?: boolean; alias: string; isin?: string | null; exchangeCode?: string | null; onlinked?: (symbol: string) => void } = $props();

  const clean = (s: string) => s.replace(/\b(ucits|etf|1c|1cc|acc|ac|cl1|usd|eur|qta.*)\b/gi, ' ').replace(/[-/]+/g, ' ').replace(/\s+/g, ' ').trim();
  let exId = $state<string>('');
  let query = $state('');
  let hits = $state<SearchHit[]>([]);
  let busy = $state(false);
  let err = $state<string | null>(null);
  let picked = $state<{ hit: SearchHit; quote: Quote | null } | null>(null);
  let manual = $state('');
  let isinField = $state('');
  let fundCur = $state('');

  $effect(() => {
    if (!open) return;
    exId = exchangeByCode(exchangeCode)?.id || '';
    isinField = isin || (alias.match(/\b[A-Z]{2}[A-Z0-9]{9}\d\b/)?.[0] ?? '');
    query = isinField || clean(alias);
    picked = null; manual = ''; fundCur = '';
    run();
  });

  async function run() {
    if (!query.trim()) return;
    busy = true; err = null;
    try { hits = await searchSymbols(query.trim()); }
    catch (e) { err = (e as Error).message; hits = []; }
    finally { busy = false; }
  }
  const filtered = $derived.by(() => {
    if (!exId) return hits;
    const ex = EXCHANGES.find((e) => e.id === exId)!;
    const f = hits.filter((h) => exchangeOfSymbol(h.symbol)?.id === ex.id || (ex.id === 'TDG' && h.symbol.endsWith('.DE')));
    return f.length ? f : hits;
  });
  const exMissing = $derived(!!exId && filtered === hits && hits.length > 0);

  async function pick(hit: SearchHit) {
    picked = { hit, quote: null };
    busy = true;
    try { picked = { hit, quote: await getQuote(app.db!, { symbol: hit.symbol, isin: isinField || null, type: hit.type }, false) }; }
    finally { busy = false; }
  }
  async function confirm() {
    const sym = picked?.hit.symbol || manual.trim().toUpperCase();
    if (!sym) return;
    const q = picked?.quote;
    if (!picked && !manual.trim()) return;
    await linkAlias(app.db!, alias, {
      symbol: sym, name: picked?.hit.name || q?.name || null, isin: isinField.trim().toUpperCase() || null,
      exchange: exchangeOfSymbol(sym)?.name || picked?.hit.exchange || null, currency: q?.currency || null,
      fund_currency: fundCur || q?.fundCurrency || null, type: picked?.hit.type || null,
    });
    open = false;
    await app.reload();
    await app.refreshMarket(true);
    app.toast(t('{a} collegato a {b}.', { a: alias, b: sym }), 'ok');
    onlinked?.(sym);
  }
</script>

<Dialog bind:open title={t("Collega a un titolo quotato")} wide>
  <p class="muted">{t("Nel tuo estratto conto:")} <b class="txt">{alias}</b></p>

  <div class="field">
    <span class="label">{t("Dove l'hai comprato?")}</span>
    <div class="chips" role="radiogroup" aria-label={t("Borsa di acquisto")}>
      <button role="radio" aria-checked={exId === ''} class:on={exId === ''} onclick={() => (exId = '')}>{t("Non so")}</button>
      {#each EXCHANGES.filter((e) => e.id !== 'TDG') as e}
        <button role="radio" aria-checked={exId === e.id} class:on={exId === e.id} onclick={() => (exId = e.id)}>{t(e.short)}</button>
      {/each}
    </div>
    <span class="hint">{t("Lo stesso titolo ha un prezzo diverso su ogni borsa. Scegli quella indicata nella conferma d'ordine: per Fineco e la maggior parte delle banche italiane è Milano.")}</span>
  </div>

  <div class="field">
    <label for="lq">{t("Cerca per ISIN, nome o simbolo")}</label>
    <div class="row"><input id="lq" type="search" bind:value={query} onkeydown={(e) => e.key === 'Enter' && run()} /><button class="btn" onclick={run}><Icon name="search" size={15} />{t("Cerca")}</button></div>
  </div>

  <div class="results" role="listbox" aria-label={t("Risultati")}>
    {#if busy && !hits.length}<p class="hint pad">{t("Ricerca in corso…")}</p>
    {:else if err}<p class="hint pad">{t('Ricerca non riuscita: {e}. Puoi inserire il simbolo a mano qui sotto.', { e: err })}</p>
    {:else if !hits.length}<p class="hint pad">{t("Nessun risultato. Prova con l'ISIN (lo trovi nella conferma d'ordine) oppure inserisci il simbolo a mano.")}</p>
    {:else}
      {#if exMissing}<p class="hint pad">{t("Nessun risultato sulla borsa scelta: mostro tutte le borse.")}</p>{/if}
      {#each filtered as h}
        <button role="option" aria-selected={picked?.hit.symbol === h.symbol} class:sel={picked?.hit.symbol === h.symbol} onclick={() => pick(h)}>
          <span class="sym num">{h.symbol}</span><span class="nm">{h.name}</span><span class="tag">{t(exchangeOfSymbol(h.symbol)?.short || h.exchange)}</span>
        </button>
      {/each}
    {/if}
  </div>

  {#if picked}
    <div class="preview">
      {#if busy}<span class="hint">{t("Verifico il prezzo…")}</span>
      {:else if picked.quote?.price != null}
        <Icon name="check" /><div><b>{picked.hit.symbol}</b> · {picked.hit.name}<br /><span class="muted">{t('Ultimo prezzo {p} · quotato in {c}', { p: money(picked.quote.price, picked.quote.currency || 'EUR'), c: picked.quote.currency || '?' })}</span></div>
      {:else}
        <Icon name="alert" /><div><b>{t('Nessun prezzo per {x}.', { x: picked.hit.symbol })}</b> <span class="muted">{picked.quote?.error || ''}</span> {t("Puoi collegarlo comunque e inserire un prezzo manuale.")}</div>
      {/if}
    </div>
  {/if}

  <div class="grid">
    <div class="field"><label for="ms">{t("Oppure inserisci il simbolo")}</label><input id="ms" type="text" placeholder={t("Es. XD9U.MI, SXR8.DE, VWCE.DE")} bind:value={manual} oninput={() => (picked = null)} /></div>
    <div class="field"><label for="li">{t("ISIN")}</label><input id="li" type="text" placeholder={t("IE00…")} bind:value={isinField} /></div>
    <div class="field"><label for="fc">{t("Valuta del fondo")}</label><select id="fc" bind:value={fundCur}><option value="">{t("Non indicata")}</option><option>EUR</option><option>USD</option><option>GBP</option><option>CHF</option><option>JPY</option></select></div>
  </div>

  {#snippet footer()}
    <button class="btn" onclick={() => (open = false)}>{t("Annulla")}</button>
    <button class="btn primary" disabled={!picked && !manual.trim()} onclick={confirm}>{picked ? t('Collega a {x}', { x: picked.hit.symbol }) : manual.trim() ? t('Collega a {x}', { x: manual.trim().toUpperCase() }) : t('Collega')}</button>
  {/snippet}
</Dialog>

<style>
  .txt { color: var(--text); }
  .chips { display: flex; gap: 6px; flex-wrap: wrap; }
  .chips button { border: 1px solid var(--line-2); background: var(--surface); border-radius: 99px; padding: 5px 12px; font-size: 13px; font-weight: 550; color: var(--text-2); }
  .chips button.on { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
  .row { display: flex; gap: 8px; } .row input { flex: 1; }
  .results { border: 1px solid var(--line); border-radius: var(--r); max-height: 260px; overflow: auto; padding: 4px; }
  .results button { display: flex; gap: 12px; align-items: center; width: 100%; text-align: left; border: 0; background: transparent; padding: 9px 10px; border-radius: 7px; }
  .results button:hover, .results button.sel { background: var(--accent-soft); }
  .sym { font-weight: 650; min-width: 96px; }
  .nm { flex: 1; min-width: 0; }
  .pad { padding: 10px; }
  .preview { display: flex; gap: 10px; align-items: flex-start; padding: 12px 14px; border-radius: var(--r); background: var(--surface-2); font-size: 13.5px; }
  .grid { display: grid; grid-template-columns: 1.4fr 1fr 0.8fr; gap: 12px; }
</style>
