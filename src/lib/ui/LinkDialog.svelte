<script lang="ts">
  import { untrack } from 'svelte';
  import { t } from '../i18n/index.svelte';
  import { app } from '../stores/app.svelte';
  import { money, num } from '../core/format';
  import { terOf } from '../core/costs';
  import { validIsin } from '../core/evidence';
  import type { Hints, Suggestion } from '../core/identify';
  import { EXCHANGES, exchangeByCode, exchangeOfSymbol } from '../core/markets';
  import type { Instrument, Quote } from '../core/types';
  import { linkAlias, setTer } from '../data/repo';
  import { exchangeById, factsOfSymbol, searchHits, suffixFor, withSuffix } from '../market/resolve';
  import { getQuote } from '../market/service';
  import Dialog from './Dialog.svelte';
  import Evidence from './Evidence.svelte';
  import Icon from './Icon.svelte';

  let { open = $bindable(false), alias, isin = null, exchangeCode = null, onlinked }:
    { open?: boolean; alias: string; isin?: string | null; exchangeCode?: string | null; onlinked?: (symbol: string) => void } = $props();

  type Key = 'exId' | 'isin' | 'symbol' | 'name' | 'ter' | 'fund';
  const EMPTY: Record<Key, string> = { exId: '', isin: '', symbol: '', name: '', ter: '', fund: '' };
  let f = $state<Record<Key, string>>({ ...EMPTY });
  let lock = $state<Partial<Record<Key, boolean>>>({});
  let found = $state<Suggestion | null>(null);
  let quote = $state<Quote | null>(null);
  let hits = $state<{ symbol: string; name: string; exchange: string; type: string }[]>([]);
  let busy = $state(false);
  let seq = 0, timer = 0;
  const known = $derived(terOf({ isin: f.isin || null, ter: null } as Instrument));
  const isinBad = $derived(!!f.isin && !validIsin(f.isin));
  const trades = $derived(app.tx.filter((x) => x.alias === alias));

  $effect(() => { if (open) untrack(start); });
  function start() {
    const inst = app.instruments.find((i) => i.id === app.aliases.find((a) => a.alias === alias)?.instrument_id);
    f = { ...EMPTY, exId: exchangeByCode(exchangeCode)?.id ?? '', isin: inst?.isin ?? isin ?? '', symbol: inst?.symbol ?? '', name: inst?.name ?? '', ter: inst?.ter != null ? String(inst.ter) : '', fund: inst?.fund_currency ?? '' };
    if (inst) f.exId = exchangeOfSymbol(inst.symbol)?.id ?? f.exId;
    lock = {}; found = null; quote = null; hits = [];
    if (inst) price(inst.symbol, ++seq); else search();
  }

  function edit(k: Key, v: string, wait = 350) {
    f[k] = k === 'isin' || k === 'symbol' ? v.trim().toUpperCase() : v;
    lock = { ...lock, [k]: !!v.trim() };
    if (k === 'exId') lock = { ...lock, symbol: false };
    if (k === 'symbol' && !lock.isin) f.isin = '';
    clearTimeout(timer);
    if (k === 'fund' || (k === 'isin' && !!f.isin && !validIsin(f.isin))) return;
    timer = window.setTimeout(search, wait);
  }

  async function search() {
    const my = ++seq;
    const ex = lock.exId ? exchangeById(f.exId) : null;
    const symbol = lock.symbol && f.symbol ? withSuffix(f.symbol, exchangeById(f.exId)) : null;
    const hints: Hints = { isin: validIsin(f.isin) && (lock.isin || !lock.symbol) ? f.isin : null, symbol, suffix: ex ? suffixFor(ex) : null, name: lock.name ? f.name : null, ter: lock.ter ? parseFloat(f.ter.replace(',', '.')) || null : null };
    busy = true;
    try {
      const { recognize } = await import('../market/recognize');
      const seen = exchangeByCode(exchangeCode);
      const [s, h, facts] = await Promise.all([
        recognize(alias, trades, { prefer: app.homeSuffixes(), acct: trades[0]?.currency || 'EUR', hints, exchange: seen ? suffixFor(seen) : null }).catch(() => null),
        searchHits(symbol || hints.isin || (lock.name ? f.name : '') || alias).catch(() => []),
        symbol && !lock.isin ? factsOfSymbol(symbol).catch(() => null) : Promise.resolve(null),
      ]);
      if (my !== seq) return;
      found = s;
      hits = h.filter((x) => x.symbol !== s?.symbol).slice(0, 8);
      if (s) fill({ symbol: s.symbol, name: s.name, isin: s.isin ?? facts?.isin ?? '', ter: s.ter != null ? String(s.ter) : facts?.ter != null ? String(facts.ter) : '', fund: s.fund ?? facts?.fund ?? '', exId: exchangeOfSymbol(s.symbol)?.id ?? '' });
      else if (facts) fill({ name: facts.name, isin: facts.isin, ter: facts.ter != null ? String(facts.ter) : '', fund: facts.fund ?? '' });
      await price(s?.symbol || symbol || '', my);
    } finally { if (my === seq) busy = false; }
  }
  function fill(v: Partial<Record<Key, string>>) { for (const [k, x] of Object.entries(v) as [Key, string][]) if (!lock[k] && x) f[k] = x; }
  async function price(sym: string, my: number) {
    quote = null;
    if (!sym) return;
    const q = await getQuote(app.db!, { symbol: sym, isin: validIsin(f.isin) ? f.isin : null, type: found?.type ?? null }, false).catch(() => null);
    if (my === seq) quote = q;
  }
  const take = (sym: string, name: string) => { lock = { ...lock, isin: false, exId: false, name: false }; f.name = name; f.exId = exchangeOfSymbol(sym)?.id ?? ''; edit('symbol', sym, 0); };

  const target = $derived(f.symbol ? withSuffix(f.symbol, exchangeById(f.exId)) : '');
  async function confirm() {
    if (!target) return;
    const type = found?.symbol === target ? found.type : hits.find((h) => h.symbol === target)?.type ?? null;
    const id = await linkAlias(app.db!, alias, { symbol: target, name: f.name.trim() || quote?.name || null, isin: validIsin(f.isin) ? f.isin : null, exchange: exchangeOfSymbol(target)?.name ?? null, currency: quote?.currency ?? found?.currency ?? null, fund_currency: f.fund || quote?.fundCurrency || null, type });
    const ter = parseFloat(f.ter.replace(',', '.'));
    if (Number.isFinite(ter)) await setTer(app.db!, id, ter);
    open = false;
    await app.reload();
    app.refreshMarket(true);
    app.toast(t('{a} collegato a {b}.', { a: alias, b: target }), 'ok');
    onlinked?.(target);
  }
</script>

<Dialog bind:open title={alias} wide>
  <div class="form">
    <div class="field w2"><label for="ld-name">{t('Nome')}</label><input id="ld-name" type="text" class:lk={lock.name} value={f.name} oninput={(e) => edit('name', e.currentTarget.value, 600)} /></div>
    <div class="field"><label for="ld-ex">{t('Borsa')}</label><select id="ld-ex" class:lk={lock.exId} value={f.exId} onchange={(e) => edit('exId', e.currentTarget.value, 0)}><option value="">–</option>{#each EXCHANGES.filter((e) => e.id !== 'TDG') as e}<option value={e.id}>{t(e.short)}</option>{/each}</select></div>
    <div class="field"><label for="ld-tk">{t('Ticker')}</label><input id="ld-tk" type="text" class:lk={lock.symbol} spellcheck="false" value={f.symbol} oninput={(e) => edit('symbol', e.currentTarget.value, 600)} /></div>
    <div class="field"><label for="ld-isin">{t('ISIN')}</label><input id="ld-isin" type="text" class:lk={lock.isin} class:bad={isinBad} maxlength="12" spellcheck="false" value={f.isin} oninput={(e) => edit('isin', e.currentTarget.value, 0)} aria-invalid={isinBad} /></div>
    <div class="field"><label for="ld-ter">{t('TER %')}</label><input id="ld-ter" type="text" inputmode="decimal" class:lk={lock.ter} value={f.ter} placeholder={known != null ? num(known, 2) : '–'} onchange={(e) => edit('ter', e.currentTarget.value, 0)} /></div>
    <div class="field"><label for="ld-fc">{t('Valuta del fondo')}</label><select id="ld-fc" class:lk={lock.fund} value={f.fund} onchange={(e) => edit('fund', e.currentTarget.value)}><option value="">–</option>{#each ['EUR', 'USD', 'GBP', 'CHF', 'JPY'] as c}<option>{c}</option>{/each}</select></div>
  </div>

  <div class="res" aria-live="polite">
    {#if busy}<p class="st"><span class="spin"><Icon name="refresh" size={16} /></span>{t('Cerco e verifico sulle tue operazioni')}</p>
    {:else if found}
      <div class="top"><b>{found.symbol}</b><span>{found.name}</span><span class="grow"></span><span class="tag {found.confident ? 'up' : 'warn'}">{found.confident ? t('Verificato') : t('Da controllare')}</span>{#if quote?.price != null}<b class="num">{money(quote.price, quote.currency || 'EUR')}</b>{/if}</div>
      <Evidence signals={found.signals} />
    {:else if target}
      <div class="top"><b>{target}</b><span>{f.name}</span><span class="grow"></span>{#if quote?.price != null}<b class="num">{money(quote.price, quote.currency || 'EUR')}</b>{:else}<span class="tag warn">{t('Nessun prezzo')}</span>{/if}</div>
    {:else}<p class="st">{t('Nessun titolo coerente con le tue operazioni. Indica ISIN, ticker o nome.')}</p>{/if}
  </div>

  {#if found?.alternatives.length || hits.length}
    <ul class="alts">
      {#each found?.alternatives ?? [] as a (a.symbol)}<li><button onclick={() => take(a.symbol, a.name)}><b>{a.symbol}</b><span>{a.name}</span><em class="num">{t('prezzi {a}/{b}', { a: a.matched, b: a.total })}</em></button></li>{/each}
      {#each hits.filter((h) => !found?.alternatives.some((a) => a.symbol === h.symbol)) as h (h.symbol)}<li><button onclick={() => take(h.symbol, h.name)}><b>{h.symbol}</b><span>{h.name}</span><em>{t(exchangeOfSymbol(h.symbol)?.short || h.exchange)}</em></button></li>{/each}
    </ul>
  {/if}

  {#snippet footer()}
    {#if Object.values(lock).some(Boolean)}<button class="btn ghost" onclick={() => { lock = {}; f = { ...EMPTY, isin: isin ?? '' }; search(); }}><Icon name="reset" size={16} />{t('Automatico')}</button><span class="grow"></span>{/if}
    <button class="btn" onclick={() => (open = false)}>{t("Annulla")}</button>
    <button class="btn primary" disabled={!target || isinBad} onclick={confirm}>{target ? t('Collega a {x}', { x: target }) : t('Collega')}</button>
  {/snippet}
</Dialog>

<style>
  .form { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
  .w2 { grid-column: span 2; }
  .field > :global(*) { width: 100%; }
  .lk { border-color: var(--accent); }
  .bad { border-color: var(--loss); }
  .res { border: 1px solid var(--line); border-radius: var(--r); padding: 12px; display: grid; gap: 8px; min-height: 68px; align-content: center; }
  .top { display: flex; align-items: center; gap: 12px; min-width: 0; } .top span:nth-child(2) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-2); }
  .grow { flex: 1; }
  .st { display: flex; align-items: center; gap: 8px; color: var(--text-2); }
  .spin { display: grid; animation: spin 0.9s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .alts { list-style: none; margin: 0; padding: 0; max-height: 264px; overflow-y: auto; }
  .alts button { width: 100%; display: grid; grid-template-columns: 96px minmax(0, 1fr) auto; gap: 12px; align-items: center; min-height: 36px; padding: 0 8px; border: 0; border-radius: var(--r-sm); background: none; text-align: left; }
  .alts button:hover { background: var(--surface-2); }
  .alts b { font-weight: 500; } .alts span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-2); } .alts em { font-style: normal; font-size: 13px; color: var(--text-3); }
  @media screen and (max-width: 640px) { .form { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
