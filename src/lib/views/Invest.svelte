<script lang="ts">
  import { mtable } from '../ui/mtable';
  import { app } from '../stores/app.svelte';
  import { t, tk } from '../i18n/index.svelte';
  import Dialog from '../ui/Dialog.svelte';
  import Icon from '../ui/Icon.svelte';
  import { allocate, roundWeights } from '../core/invest';
  import { toEur } from '../core/engine';
  import { exchangeOfSymbol } from '../core/markets';
  import { money, num, qty as fmtQty } from '../core/format';
  import { getQuote, searchSymbols } from '../market/service';
  import type { SearchHit } from '../market/yahoo';
  import { untrack } from 'svelte';

  let { open = $bindable(false) }: { open?: boolean } = $props();
  const r = $derived(app.result);

  interface Row { key: string; symbol: string; name: string; price: number; value: number; held: boolean; on: boolean; target: number; isin: string | null }
  let step = $state(1);
  let rows = $state<Row[]>([]);
  let amount = $state(+(app.settings.invest_amount || 400));
  let fee = $state(+(app.settings.invest_fee || 0));
  let mode = $state<'rebalance' | 'split'>((app.settings.invest_mode as 'rebalance' | 'split') || 'rebalance');
  let whole = $state(app.settings.invest_whole !== '0');
  let saveTarget = $state(true);

  // all'apertura: titoli in portafoglio con il loro peso (o l'obiettivo salvato)
  $effect(() => { if (open) untrack(init); });
  function init() {
    step = 1; query = ''; hits = []; err = '';
    let saved: Record<string, number> = {};
    try { saved = JSON.parse(app.settings.target_alloc || '{}'); } catch { /* */ }
    rows = r.positions.filter((p) => p.symbol && p.price > 0).map((p) => ({
      key: p.symbol!, symbol: p.symbol!, name: p.name, price: p.price, value: p.value, held: true, on: true, target: saved[p.symbol!] ?? 0, isin: p.inst?.isin ?? null,
    }));
    for (const [sym, w] of Object.entries(saved)) if (!rows.some((x) => x.symbol === sym)) addSymbol(sym, w);
    if (!Object.keys(saved).length) defaults();
  }

  /** Percentuali di partenza: pesi attuali arrotondati al 5% (45,4 · 28,4 · 25,5 → 45 · 30 · 25). */
  function defaults() {
    const sel = rows.filter((x) => x.on);
    const w = roundWeights(sel.map((x) => x.value));
    sel.forEach((x, i) => (x.target = w[i]));
    rows.filter((x) => !x.on).forEach((x) => (x.target = 0));
  }

  // fase 1: ricerca di altri strumenti
  let query = $state('');
  let hits = $state<SearchHit[]>([]);
  let searching = $state(false);
  let err = $state('');
  async function search() {
    if (query.trim().length < 2) return;
    searching = true; err = '';
    try { hits = (await searchSymbols(query.trim())).filter((h) => ['ETF', 'EQUITY', 'MUTUALFUND'].includes(h.type)).slice(0, 12); if (!hits.length) err = t('Nessun risultato.'); }
    catch (e) { err = String(e); } finally { searching = false; }
  }
  async function addSymbol(symbol: string, target = 0, name?: string) {
    if (rows.some((x) => x.symbol === symbol)) return;
    const row: Row = { key: symbol, symbol, name: name || symbol, price: 0, value: 0, held: false, on: true, target, isin: /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(query.trim().toUpperCase()) ? query.trim().toUpperCase() : null };
    rows = [...rows, row];
    try {
      const q = await getQuote(app.db!, { symbol, isin: row.isin, type: null });
      const x = rows.find((y) => y.symbol === symbol);
      if (x && q.price) { x.price = toEur(q.price, q.currency, app.market, null); x.name = name || q.name || symbol; }
    } catch { /* prezzo non disponibile: si può inserire a mano */ }
  }

  // strumento inserito a mano (non quotato o non trovato)
  let manualOpen = $state(false);
  let mName = $state('');
  let mIsin = $state('');
  let mPrice = $state(0);
  function addManual() {
    const key = 'manual:' + mName.trim();
    if (rows.some((x) => x.key === key)) return;
    rows = [...rows, { key, symbol: mName.trim(), name: mName.trim(), price: +mPrice, value: 0, held: false, on: true, target: 0, isin: mIsin.trim().toUpperCase() || null }];
    mName = ''; mIsin = ''; mPrice = 0; manualOpen = false;
  }

  const sel = $derived(rows.filter((x) => x.on));
  const sum = $derived(sel.reduce((s, x) => s + (+x.target || 0), 0));
  const ready1 = $derived(sel.length > 0);
  const ready2 = $derived(Math.abs(sum - 100) < 0.01 && amount > 0 && sel.every((x) => x.price > 0));
  const plan = $derived(step === 3 ? allocate(sel.map((x) => ({ key: x.key, price: x.price, value: mode === 'rebalance' ? x.value : 0, target: +x.target || 0 })), amount, { mode, whole, fee }) : null);

  function go(n: number) {
    if (n === 2 && step === 1 && sum === 0) defaults();
    if (n === 2 && step === 1) { const s = sel.reduce((a, x) => a + x.target, 0); if (Math.abs(s - 100) > 0.01) defaults(); }
    step = n;
  }
  async function finish() {
    await app.saveSetting('invest_amount', String(amount));
    await app.saveSetting('invest_fee', String(fee));
    await app.saveSetting('invest_mode', mode);
    await app.saveSetting('invest_whole', whole ? '1' : '0');
    if (saveTarget) await app.saveSetting('target_alloc', JSON.stringify(Object.fromEntries(sel.map((x) => [x.symbol, +x.target]))));
    open = false;
  }
  async function copyList() {
    if (!plan) return;
    const lines = plan.buys.filter((b) => b.qty > 0).map((b) => { const x = sel.find((y) => y.key === b.key)!; return `${x.symbol}${x.isin ? ` (${x.isin})` : ''}: ${t('compra {q} a circa {p}', { q: fmtQty(b.qty), p: money(x.price, 'EUR') })}`; });
    try { await navigator.clipboard.writeText(lines.join('\n')); app.toast(t('Elenco copiato.'), 'ok'); } catch { /* */ }
  }
  const STEPS = [tk('Strumenti'), tk('Importo e percentuali'), tk('Cosa comprare')];
</script>

<Dialog bind:open title={t('Investi un importo')} wide>
  <ol class="steps">{#each STEPS as s, i}<li class:on={step === i + 1} class:done={step > i + 1}><b>{#if step > i + 1}<Icon name="check" size={12} />{:else}{i + 1}{/if}</b>{t(s)}</li>{/each}</ol>

  {#if step === 1}
    <p class="hint">{t('Scegli su quali strumenti investire: quelli che hai già e, se vuoi, altri da cercare per ISIN o ticker.')}</p>
    <div class="list">
      {#each rows as x (x.key)}
        {@const ex = exchangeOfSymbol(x.symbol)}
        <label class="pick"><input type="checkbox" bind:checked={x.on} />
          <span class="nm"><b>{x.symbol.replace(/\.[A-Z]+$/, '')}</b> <span class="faint">{x.name !== x.symbol ? x.name : ''}</span><small class="faint">{ex ? t(ex.name) : x.symbol}{x.held ? ` · ${t('in portafoglio')}` : ` · ${t('nuovo')}`}</small></span>
          <span class="num">{x.price ? money(x.price, 'EUR') : t('prezzo da inserire')}</span>
          {#if !x.held}<button class="icon-btn" aria-label={t('Rimuovi')} onclick={(e) => { e.preventDefault(); rows = rows.filter((y) => y.key !== x.key); }}><Icon name="x" size={14} /></button>{/if}
        </label>
      {/each}
    </div>
    <div class="srch">
      <input type="search" placeholder={t('ISIN o ticker, es. IE00B4L5Y983 o SWDA')} bind:value={query} onkeydown={(e) => e.key === 'Enter' && search()} />
      <button class="btn" onclick={search} disabled={searching}><Icon name="search" size={15} />{searching ? t('Cerco…') : t('Cerca')}</button>
    </div>
    {#if !manualOpen}
      <button class="lnk" onclick={() => (manualOpen = true)}>{t('Non lo trovi? Inseriscilo a mano')}</button>
    {:else}
      <div class="manual">
        <div class="field"><label for="mn">{t('Nome o ticker')}</label><input id="mn" type="text" bind:value={mName} placeholder={t('Es. Fondo pensione, BTP 2035')} /></div>
        <div class="field"><label for="mi">{t('ISIN (facoltativo)')}</label><input id="mi" type="text" bind:value={mIsin} /></div>
        <div class="field"><label for="mp">{t('Prezzo per quota')}</label><span class="in"><input id="mp" type="number" min="0" step="0.01" bind:value={mPrice} /><i>€</i></span></div>
        <button class="btn" onclick={addManual} disabled={!mName.trim() || !(mPrice > 0)}>{t('Aggiungi')}</button>
      </div>
    {/if}
    {#if hits.length}
      <div class="hits">
        {#each hits as h (h.symbol)}
          <button class="hit" onclick={() => { addSymbol(h.symbol, 0, h.name); hits = []; query = ''; }} disabled={rows.some((x) => x.symbol === h.symbol)}>
            <b>{h.symbol}</b><span>{h.name}</span><span class="faint">{h.exchange} · {h.type}</span>
          </button>
        {/each}
      </div>
    {/if}
    {#if err}<p class="hint">{err}</p>{/if}

  {:else if step === 2}
    <div class="top">
      <div class="field"><label for="ia">{t('Importo da investire')}</label><span class="in"><input id="ia" type="number" min="1" step="50" bind:value={amount} /><i>€</i></span></div>
      <div class="field"><label for="if">{t('Commissione per ordine')}</label><span class="in"><input id="if" type="number" min="0" step="0.5" bind:value={fee} /><i>€</i></span></div>
      <div class="field"><span class="label">{t('Come dividere')}</span>
        <div class="seg"><button aria-pressed={mode === 'rebalance'} onclick={() => (mode = 'rebalance')}>{t('Ribilancia')}</button><button aria-pressed={mode === 'split'} onclick={() => (mode = 'split')}>{t('Solo l’importo')}</button></div></div>
    </div>
    <p class="hint">{mode === 'rebalance' ? t('Ribilancia: compra di più ciò che è sotto la sua percentuale, così dopo l’acquisto il portafoglio si avvicina all’obiettivo. Non vende nulla.') : t('Solo l’importo: divide la somma secondo le percentuali, senza guardare il portafoglio.')}</p>
    <div class="tbl-wrap"><table class="tbl" use:mtable>
      <thead><tr><th>{t('Strumento')}</th><th class="n">{t('Prezzo')}</th><th class="n">{t('Peso attuale')}</th><th class="n">{t('Obiettivo')}</th></tr></thead>
      <tbody>
        {#each sel as x (x.key)}
          {@const totSel = sel.reduce((s, y) => s + y.value, 0)}
          <tr><td><b>{x.symbol.replace(/\.[A-Z]+$/, '')}</b> <span class="faint small">{x.name !== x.symbol ? x.name : ''}</span></td>
            <td class="n">{#if x.held}<span class="num">{money(x.price, 'EUR')}</span>{:else}<span class="in sm"><input type="number" min="0" step="0.01" bind:value={x.price} /><i>€</i></span>{/if}</td>
            <td class="n num muted">{totSel ? num((x.value / totSel) * 100, 1) + '%' : '–'}</td>
            <td class="n"><span class="in sm"><input type="number" min="0" max="100" step="5" bind:value={x.target} /><i>%</i></span></td></tr>
        {/each}
      </tbody>
      <tfoot><tr><td colspan="3"><button class="lnk" onclick={defaults}>{t('Usa i pesi attuali arrotondati')}</button></td><td class="n num {Math.abs(sum - 100) < 0.01 ? 'up' : 'down'}"><b>{num(sum, 0)}%</b></td></tr></tfoot>
    </table></div>
    {#if Math.abs(sum - 100) >= 0.01}<p class="hint down">{t('Le percentuali devono sommare 100.')}</p>{/if}

  {:else if plan}
    <div class="top">
      <div class="seg"><button aria-pressed={whole} onclick={() => (whole = true)}>{t('Quote intere')}</button><button aria-pressed={!whole} onclick={() => (whole = false)}>{t('Quote frazionate')}</button></div>
      <span class="hint">{whole ? t('Per le banche che non permettono frazioni di quota, come Fineco.') : t('Per broker e piani di accumulo che comprano frazioni di quota.')}</span>
    </div>
    <div class="tbl-wrap"><table class="tbl" use:mtable>
      <thead><tr><th>{t('Strumento')}</th><th class="n">{t('Prezzo')}</th><th class="n">{t('Quote da comprare')}</th><th class="n">{t('Spesa')}</th><th class="n">{t('Peso dopo')}</th><th class="n">{t('Obiettivo')}</th></tr></thead>
      <tbody>
        {#each plan.buys as b (b.key)}
          {@const x = sel.find((y) => y.key === b.key)!}
          <tr class:zero={b.qty === 0}><td><b>{x.symbol.replace(/\.[A-Z]+$/, '')}</b> <span class="faint small">{x.isin || x.symbol}</span></td>
            <td class="n num">{money(x.price, 'EUR')}</td>
            <td class="n num big">{b.qty ? fmtQty(b.qty) : '0'}</td>
            <td class="n num">{money(b.cost, 'EUR')}{#if b.fee}<small class="faint"> + {money(b.fee, 'EUR')}</small>{/if}</td>
            <td class="n num">{num(b.afterPct, 1)}%</td>
            <td class="n num muted">{num(b.targetPct, 1)}%</td></tr>
        {/each}
      </tbody>
    </table></div>
    <div class="sum">
      <div><span class="label">{t('Speso in quote')}</span><b class="num">{money(plan.spent, 'EUR')}</b></div>
      <div><span class="label">{t('Commissioni')}</span><b class="num">{money(plan.fees, 'EUR')}</b></div>
      <div><span class="label">{t('Resta in liquidità')}</span><b class="num">{money(plan.left, 'EUR')}</b></div>
    </div>
    <p class="hint">{t('I prezzi sono quelli attuali: al momento dell’ordine possono essere leggermente diversi. Lascia un piccolo margine o usa ordini con limite.')}</p>
    <label class="check"><input type="checkbox" bind:checked={saveTarget} /><span>{t('Salva queste percentuali come allocazione obiettivo')}</span></label>
  {/if}

  {#snippet footer()}
    {#if step > 1}<button class="btn" onclick={() => (step -= 1)}><Icon name="back" size={15} />{t('Indietro')}</button>{/if}
    <span class="grow"></span>
    {#if step === 1}<button class="btn primary" disabled={!ready1} onclick={() => go(2)}>{t('Avanti')}<Icon name="arrow" size={15} /></button>
    {:else if step === 2}<button class="btn primary" disabled={!ready2} onclick={() => go(3)}>{t('Calcola')}<Icon name="arrow" size={15} /></button>
    {:else}<button class="btn" onclick={copyList}><Icon name="file" size={15} />{t('Copia elenco')}</button><button class="btn primary" onclick={finish}>{t('Fatto')}</button>{/if}
  {/snippet}
</Dialog>

<style>
  .steps { list-style: none; display: flex; gap: 18px; margin: 0; padding: 0; font-size: 13px; color: var(--text-3); }
  .steps li { display: flex; align-items: center; gap: 8px; }
  .steps b { width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; font-size: 12px; border: 1px solid var(--line-2); }
  .steps li.on { color: var(--text); font-weight: 600; }
  .steps li.on b { background: var(--accent); border-color: var(--accent); color: var(--on-accent, #fff); }
  .steps li.done b { background: var(--accent-soft); border-color: var(--accent); color: var(--accent); }
  .list { display: grid; border: 1px solid var(--line); border-radius: var(--r); }
  .pick { display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; gap: 12px; align-items: center; padding: 10px 12px; border-bottom: 1px solid var(--line); cursor: pointer; }
  .pick:last-child { border-bottom: 0; }
  .pick input { width: 16px; height: 16px; accent-color: var(--accent); }
  .nm { display: grid; min-width: 0; }
  .nm > span, .nm small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .nm small { font-size: 12px; }
  .srch { display: flex; gap: 8px; }
  .srch input { flex: 1; }
  .hits { display: grid; gap: 4px; max-height: 240px; overflow: auto; }
  .hit { display: grid; grid-template-columns: 110px minmax(0, 1fr) auto; gap: 10px; text-align: left; border: 1px solid var(--line); background: var(--surface); border-radius: var(--r-sm); padding: 8px 10px; font-size: 13px; }
  .hit:hover { background: var(--surface-2); }
  .hit span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .top { display: flex; gap: 14px; align-items: end; flex-wrap: wrap; }
  .top .field { min-width: 160px; }
  .in { display: flex; align-items: center; border: 1px solid var(--line-2); border-radius: var(--r-sm); background: var(--surface); min-height: 36px; }
  .in input { border: 0; background: transparent; width: 100%; min-width: 0; outline: none; font-variant-numeric: tabular-nums; text-align: right; }
  .in i { font-style: normal; color: var(--text-3); padding: 0 10px 0 4px; font-size: 13px; }
  .in.sm { width: 110px; margin-left: auto; min-height: 32px; }
  .in:focus-within { border-color: var(--accent); }
  .n { text-align: right; }
  .small { font-size: 12px; }
  .big { font-size: 15px; font-weight: 650; }
  tr.zero td { color: var(--text-3); }
  .lnk { border: 0; background: none; color: var(--accent); padding: 0; cursor: pointer; font-size: 12.5px; justify-self: start; }
  .sum { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; padding: 12px 14px; background: var(--surface-2); border-radius: var(--r); }
  .sum div { display: grid; gap: 2px; }
  .sum b { font-size: 17px; }
  .check { display: flex; gap: 10px; align-items: center; font-size: 13.5px; }
  .check input { width: 16px; height: 16px; accent-color: var(--accent); }
  .grow { flex: 1; }
  .manual { display: grid; grid-template-columns: 1.4fr 1fr 150px auto; gap: 10px; align-items: end; padding: 12px; border: 1px dashed var(--line-2); border-radius: var(--r); }
</style>
