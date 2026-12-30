<script lang="ts">
  import { untrack } from 'svelte';
  import { t } from '../i18n/index.svelte';
  import { app } from '../stores/app.svelte';
  import { EXCHANGES, exchangeOfSymbol } from '../core/markets';
  import { validIsin } from '../core/evidence';
  import { money, num } from '../core/format';
  import { parseNum } from '../core/parse';
  import type { ImportRow } from '../core/types';
  import { ensureAccount, importRows, linkAlias, setTer } from '../data/repo';
  import { borsaFacts, exchangeById, factsOfSymbol, fxFor, listingsOf, probe, searchHits, symbolFor, withSuffix, type Probe } from '../market/resolve';
  import Dialog from './Dialog.svelte';
  import Icon from './Icon.svelte';

  let { open = $bindable(false) }: { open?: boolean } = $props();

  const today = new Date().toISOString().slice(0, 10);
  let q = $state('');
  let hits = $state<{ symbol: string; name: string; exchange: string; type: string }[] | null>(null);
  let instSel = $state('');
  let symbol = $state('');
  let name = $state('');
  let isin = $state('');
  let exId = $state('');
  let ter = $state('');
  let side = $state<'buy' | 'sell'>('buy');
  let date = $state(today);
  let qtyS = $state('');
  let priceS = $state('');
  let feeS = $state('');
  let eurS = $state('');
  let accSel = $state(app.accounts[0] ? String(app.accounts[0].id) : 'new');
  let accName = $state('');
  let deposit = $state(false);
  let busy = $state(false);
  let info = $state<Probe | null>(null);
  let fx = $state<((d: string) => number | null) | null>(null);
  let ref = $state<{ isin: string | null; ter: number | null; code: string | null }>({ isin: null, ter: null, code: null });

  type Key = 'isin' | 'symbol' | 'name' | 'ter';
  let lock = $state<Partial<Record<Key, boolean>>>({});
  let seq = 0, fseq = 0, timer = 0;

  $effect(() => { if (open) untrack(reset); });
  function reset() {
    lock = {}; seq++; fseq++; clearTimeout(timer);
    q = ''; hits = null; instSel = ''; symbol = ''; name = ''; isin = ''; exId = ''; ter = ''; side = 'buy'; date = today;
    qtyS = ''; priceS = ''; feeS = ''; eurS = ''; deposit = false; info = null; fx = null; ref = { isin: null, ter: null, code: null };
    accSel = app.accounts[0] ? String(app.accounts[0].id) : 'new';
  }

  const qty = $derived(parseNum(qtyS) ?? 0);
  const price = $derived(parseNum(priceS));
  const fee = $derived(Math.abs(parseNum(feeS) ?? 0));
  const cur = $derived(info?.currency || 'EUR');
  const rate = $derived(cur === 'EUR' ? 1 : fx ? fx(date) : null);
  const gross = $derived(price != null && qty > 0 && rate ? qty * price * rate : null);
  const autoEur = $derived(gross == null ? null : side === 'buy' ? gross + fee : gross - fee);
  const eur = $derived(parseNum(eurS) ?? autoEur);
  const bar = $derived(info?.hist?.bars.find((b) => b.d === date) ?? null);
  const priceWarn = $derived(!!bar && price != null && (price < bar.l * 0.997 || price > bar.h * 1.003));
  const isinWarn = $derived(!!isin && !!ref.isin && isin.toUpperCase() !== ref.isin.toUpperCase());
  const codeWarn = $derived(!!ref.code && !!symbol && symbol.split('.')[0] !== ref.code);
  const terWarn = $derived(ref.ter != null && parseNum(ter) != null && Math.abs(parseNum(ter)! - ref.ter) > 0.005);
  const valid = $derived(!!symbol && qty > 0 && price != null && price > 0 && eur != null && eur > 0 && !!date && date <= today && (accSel !== 'new' || !!accName.trim()));

  function live(v: string) { q = v; clearTimeout(timer); if (v.trim().length < 2) { hits = null; return; } timer = window.setTimeout(find, 300); }
  async function find() { const my = ++fseq; const h = await searchHits(q).catch(() => []); if (my === fseq) hits = h; }
  function pick(h: { symbol: string; name: string }) { hits = null; q = ''; instSel = ''; lock = {}; isin = ''; ter = ''; name = h.name; load(h.symbol); }

  async function load(sym: string) {
    const my = ++seq;
    busy = true;
    try {
      symbol = sym.toUpperCase();
      exId = exchangeOfSymbol(symbol)?.id ?? '';
      const from = new Date(Date.parse(date || today) - 20 * 864e5).toISOString().slice(0, 10);
      const [found, facts] = await Promise.all([probe(symbol, from), factsOfSymbol(symbol).catch(() => null)]);
      const rates = found.currency && found.currency !== 'EUR' ? await fxFor(found.currency, from) : null;
      if (my !== seq) return;
      info = found; fx = rates;
      if (!lock.name && (facts?.name || found.name)) name = facts?.name || found.name || '';
      if (!lock.isin && facts?.isin) isin = facts.isin;
      if (!lock.ter && facts?.ter != null) ter = String(facts.ter);
      await check(my);
    } finally { if (my === seq) busy = false; }
  }

  async function byIsin(v: string) {
    isin = v.trim().toUpperCase();
    lock.isin = !!isin;
    if (!validIsin(isin)) { ref = { isin: null, ter: null, code: null }; return; }
    if (lock.symbol) { await check(seq); return; }
    const my = ++seq;
    busy = true;
    const ex = exchangeById(exId);
    const homes = app.homeSuffixes();
    const list = await searchHits(isin).catch(() => []);
    const best = (ex ? await symbolFor(isin, '', ex).catch(() => null) : null) ?? (list.find((h) => homes.some((x) => x && h.symbol.endsWith(x))) ?? list[0])?.symbol;
    if (my !== seq) return;
    busy = false;
    if (best) await load(best);
  }
  async function byName(v: string) {
    name = v.trim();
    lock.name = !!name;
    if (name.length < 2 || symbol) return;
    q = name;
    await find();
    if (!symbol && hits?.length) await load(hits[0].symbol);
  }

  async function check(my = seq) {
    ref = { isin: null, ter: null, code: null };
    if (!isin || !symbol) return;
    if (/\.MI$/.test(symbol)) {
      const f = await borsaFacts(isin.toUpperCase());
      if (f && my === seq) { ref = { isin: null, ter: f.ter, code: f.code }; if (!lock.ter && f.ter != null) ter = String(f.ter); }
    } else {
      const l = await listingsOf(isin.toUpperCase());
      if (my === seq && l.length && !l.some((x) => x.ticker === symbol.split('.')[0])) ref = { ...ref, code: l.find((x) => x.ticker && x.ticker !== '-')?.ticker ?? null };
    }
  }

  function pickInstrument(id: string) {
    instSel = id;
    const i = app.instruments.find((x) => String(x.id) === id);
    if (!i) return;
    lock = { isin: !!i.isin, ter: i.ter != null, name: !!i.name };
    name = i.name || ''; isin = i.isin || ''; ter = i.ter != null ? String(i.ter) : '';
    load(i.symbol);
  }

  async function setExchange(id: string) {
    exId = id;
    const ex = exchangeById(id);
    if (!ex) return;
    busy = true;
    const s = await symbolFor(isin || null, symbol, ex);
    busy = false;
    if (s) await load(s);
  }

  async function save() {
    if (!valid || eur == null) return;
    busy = true;
    try {
      const accountId = accSel === 'new' ? await ensureAccount(app.db!, accName.trim()) : +accSel;
      const inst = app.instruments.find((i) => i.symbol === symbol);
      const alias = (inst && app.aliases.find((a) => a.instrument_id === inst.id)?.alias) || (name || symbol).toLowerCase();
      const stamp = new Date().toISOString();
      const amount = side === 'buy' ? -eur : eur;
      const unit = (side === 'buy' ? eur - fee : eur + fee) / qty;
      const base = { valueDate: date, currency: 'EUR', sure: true, group: 'manuale', isin: isin || null, ticker: symbol, exchange: null, tax: null, pending: false } as const;
      const trade = { ...base, i: 1, date, description: `${side === 'buy' ? t('Acquisto') : t('Vendita')} ${name || symbol}`, fullDesc: `manual ${stamp}`, amount, kind: side, alias, quantity: qty, price: +unit.toFixed(6), fee } as ImportRow;
      const cash = { ...base, i: 0, date, description: side === 'buy' ? t('Versamento per {x}', { x: name || symbol }) : t('Prelievo da {x}', { x: name || symbol }), fullDesc: `manual ${stamp} cash`, amount: -amount, kind: side === 'buy' ? 'deposit' : 'withdrawal', alias: null, quantity: null, price: null, fee: null, isin: null, ticker: null } as ImportRow;
      const rows: ImportRow[] = !deposit ? [trade] : side === 'buy' ? [cash, trade] : [trade, cash];
      await importRows(app.db!, { accountId, filename: t('Inserimento manuale · {x}', { x: name || symbol }), format: 'manual', rows });
      const id = await linkAlias(app.db!, alias, { symbol, name: name || null, isin: isin ? isin.toUpperCase() : null, exchange: null, currency: info?.currency ?? null, fund_currency: null, type: null });
      const tv = parseNum(ter);
      if (tv != null) await setTer(app.db!, id, tv);
      await app.reload();
      app.refreshMarket(true, true);
      app.toast(t('Operazione registrata.'));
      open = false;
    } catch (e) { app.toast(t('Salvataggio non riuscito: {e}', { e: (e as Error).message }), 'bad'); }
    finally { busy = false; }
  }
</script>

<Dialog bind:open title={t('Aggiungi un’operazione')} wide>
  <div class="sec">
    <h3>{t('Titolo')}</h3>
    <div class="pick">
      {#if app.instruments.length}
        <select aria-label={t('Titolo già presente')} value={instSel} onchange={(e) => pickInstrument(e.currentTarget.value)}>
          <option value="">{t('Titolo già presente…')}</option>
          {#each app.instruments as i}<option value={String(i.id)}>{i.name || i.symbol} · {i.symbol}</option>{/each}
        </select>
      {/if}
      <input type="search" placeholder={t('Cerca per nome, ISIN o ticker')} value={q} oninput={(e) => live(e.currentTarget.value)} aria-label={t('Cerca un titolo')} />
    </div>
    {#if hits}
      {#if !hits.length}<p class="hint">{t('Nessun risultato. Prova con l’ISIN o il ticker.')}</p>
      {:else}<div class="hits">{#each hits as h (h.symbol)}<button class="hit" onclick={() => pick(h)}><b class="mono">{h.symbol}</b><span>{h.name}</span><span class="faint">{h.exchange}</span></button>{/each}</div>{/if}
    {/if}
    <div class="g4">
      <div class="field span4"><label for="mt-name">{t('Nome')}</label><input type="text" id="mt-name" value={name} onchange={(e) => byName(e.currentTarget.value)} /></div>
      <div class="field"><label for="mt-ex">{t('Borsa')}</label>
        <select id="mt-ex" value={exId} onchange={(e) => setExchange(e.currentTarget.value)}><option value="">–</option>{#each EXCHANGES as e}<option value={e.id}>{t(e.short)}</option>{/each}</select></div>
      <div class="field"><label for="mt-sym">{t('Ticker')}</label>
        <input type="text" id="mt-sym" class="mono" value={symbol} class:yel={codeWarn} spellcheck="false" onchange={(e) => { const v = e.currentTarget.value.trim(); lock.symbol = !!v; if (v) load(withSuffix(v, exchangeById(exId))); else symbol = ''; }} />
        {#if codeWarn}<span class="hint w">{t('Per questo ISIN la fonte indica {x}.', { x: ref.code ?? '' })}</span>{/if}</div>
      <div class="field"><label for="mt-isin">{t('ISIN')}</label>
        <input type="text" id="mt-isin" class="mono" value={isin} class:yel={isinWarn || (!!isin && !validIsin(isin))} maxlength="12" spellcheck="false" onchange={(e) => byIsin(e.currentTarget.value)} />{#if isin && !validIsin(isin)}<span class="hint w">{t('ISIN non valido')}</span>{/if}</div>
      <div class="field"><label for="mt-ter">{t('TER %')}</label>
        <input type="text" id="mt-ter" inputmode="decimal" value={ter} oninput={(e) => { ter = e.currentTarget.value; lock.ter = !!ter.trim(); }} class:yel={terWarn} placeholder="–" />
        {#if terWarn}<span class="hint w">{t('Borsa Italiana indica {x}%.', { x: num(ref.ter ?? 0, 2) })}</span>{/if}</div>
    </div>
    {#if symbol}<p class="hint">{busy ? t('Verifico…') : info?.hist ? `${name || symbol} · ${t('ultimo prezzo')} ${money(info.price ?? 0, cur, 2)}` : t('Nessuno storico per questo simbolo: puoi salvarlo lo stesso.')}</p>{/if}
  </div>

  <div class="sec">
    <h3>{t('Operazione')}</h3>
    <div class="g4">
      <div class="field"><label for="mt-side">{t('Tipo')}</label>
        <select id="mt-side" bind:value={side}><option value="buy">{t('Acquisto')}</option><option value="sell">{t('Vendita')}</option></select></div>
      <div class="field"><label for="mt-date">{t('Data')}</label><input id="mt-date" type="date" max={today} bind:value={date} onchange={() => symbol && load(symbol)} /></div>
      <div class="field"><label for="mt-q">{t('Quantità')}</label><input type="text" id="mt-q" inputmode="decimal" class="n" bind:value={qtyS} /></div>
      <div class="field"><label for="mt-p">{t('Prezzo')} ({cur})</label><input type="text" id="mt-p" inputmode="decimal" class="n" class:yel={priceWarn} bind:value={priceS} />
        {#if bar}<span class="hint" class:w={priceWarn}>{t('Range del giorno: {a} – {b}', { a: num(bar.l, 4), b: num(bar.h, 4) })}</span>{/if}</div>
      <div class="field"><label for="mt-f">{t('Commissioni')} (€)</label><input type="text" id="mt-f" inputmode="decimal" class="n" bind:value={feeS} placeholder="0" /></div>
      <div class="field"><label for="mt-eur">{side === 'buy' ? t('Totale addebitato') : t('Totale accreditato')} (€)</label>
        <input type="text" id="mt-eur" inputmode="decimal" class="n" bind:value={eurS} placeholder={autoEur != null ? num(autoEur, 2) : '–'} /></div>
      <div class="field span2"><label for="mt-acc">{t('Conto')}</label>
        <div class="row"><select id="mt-acc" bind:value={accSel}>{#each app.accounts as a}<option value={String(a.id)}>{a.name}</option>{/each}<option value="new">{t('Nuovo conto…')}</option></select>
        {#if accSel === 'new'}<input type="text" bind:value={accName} placeholder={t('Nome del conto')} aria-label={t('Nome del nuovo conto')} />{/if}</div></div>
    </div>
    <label class="check"><input type="checkbox" bind:checked={deposit} />{side === 'buy' ? t('Registra anche il versamento di pari importo') : t('Registra anche il prelievo di pari importo')}</label>
  </div>

  {#snippet footer()}
    <button class="btn" onclick={() => (open = false)}>{t('Annulla')}</button>
    <button class="btn primary" disabled={!valid || busy} onclick={save}>{t('Salva operazione')}</button>
  {/snippet}
</Dialog>

<style>
  .sec { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .sec + .sec { border-top: 1px solid var(--line); padding-top: 16px; }
  .pick { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr); gap: 12px; }
  .hits { display: grid; gap: 2px; max-height: 220px; overflow: auto; }
  .hit { display: grid; grid-template-columns: 110px minmax(0, 1fr) auto; gap: 12px; align-items: center; text-align: left; border: 0; background: none; min-height: 36px; padding: 0 8px; border-radius: var(--r-sm); color: var(--text); cursor: pointer; }
  .hit:hover, .hit:focus-visible { background: var(--surface-3); }
  .hit span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .g4 { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; align-items: start; }
  .span2 { grid-column: span 2; } .span4 { grid-column: 1 / -1; }
  .field { min-width: 0; }
  .field input, .field select { min-height: 36px; width: 100%; }
  .row { display: flex; gap: 8px; } .row > * { flex: 1; min-width: 0; }
  .mono { font-family: var(--mono, ui-monospace, monospace); text-transform: uppercase; }
  input.n { text-align: right; font-variant-numeric: tabular-nums; }
  .yel { background: color-mix(in oklab, var(--warn) 16%, var(--surface)) !important; border-color: color-mix(in oklab, var(--warn) 70%, var(--line-2)) !important; }
  .w { color: color-mix(in oklab, var(--warn) 75%, var(--text)); }
  @media (max-width: 640px) { .pick { grid-template-columns: minmax(0, 1fr); } .g4 { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
