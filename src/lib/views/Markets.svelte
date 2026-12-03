<script lang="ts">
  import { mtable } from '../ui/mtable';
  import { app } from '../stores/app.svelte';
  import { type StockList, markets, type Rating as RatingKey } from '../stores/markets.svelte';
  import { t, tk } from '../i18n/index.svelte';
  import { COMMODITIES, COMMODITY_GROUPS, SECTORS, STOCKS, stockBySymbol, type CommodityGroup } from '../market/universe';
  import { bigMoney, money, num, pct, timeIt, tone } from '../core/format';
  import { searchSymbols } from '../market/service';
  import type { SearchHit } from '../market/yahoo';
  import Icon from '../ui/Icon.svelte';
  import Star from '../ui/Star.svelte';
  import Rating from '../ui/Rating.svelte';
  import Sparkline from '../ui/Sparkline.svelte';
  import TickerTape from '../ui/TickerTape.svelte';
  import { untrack } from 'svelte';

  type Tab = 'stocks' | 'commodities' | 'sectors';
  let tab = $state<Tab>((app.settings.mk_tab as Tab) || 'stocks');
  type ListKind = StockList | 'mine';
  const LISTS: [ListKind, string][] = [['trending', tk('Trending')], ['most_actives', tk('Più scambiati')], ['day_gainers', tk('Rialzi')], ['day_losers', tk('Ribassi')], ['all', tk('Tutti i titoli')], ['mine', tk('La mia lista')]];
  let list = $state<ListKind>((LISTS.find((l) => l[0] === app.settings.mk_list)?.[0]) || 'trending');
  let rows0 = $state<string[]>([]);
  let clist = $state<'all' | 'mine'>('all');
  function setList(k: ListKind) { list = k; sector = null; app.saveSetting('mk_list', k); loadRows(); }
  async function loadRows() {
    const k = list;
    const syms = k === 'mine' ? markets.watchlist.filter((w) => w.kind !== 'commodity').map((w) => w.symbol) : await markets.loadList(k);
    if (list !== k) return;
    rows0 = syms;
    await markets.loadQuotes(syms);
    markets.loadConsensus(syms);
  }
  let filter = $state<'all' | RatingKey | 'news'>('all');
  let sort = $state<'consensus' | 'change' | 'cap' | 'name'>('consensus');
  let layout = $state<'rows' | 'grid'>((app.settings.mk_layout as 'rows' | 'grid') || 'rows');
  let sector = $state<string | null>(null);
  let group = $state<'all' | CommodityGroup>('all');

  const setTab = (x: Tab) => { tab = x; app.saveSetting('mk_tab', x); };
  const allStocks = STOCKS.map((s) => s.symbol);
  const allComm = COMMODITIES.map((c) => c.symbol);

  async function refresh() {
    await markets.loadList('trending');
    await loadRows();
    await markets.loadQuotes([...markets.trending.slice(0, 24), ...allComm, ...markets.watchlist.map((w) => w.symbol)]);
    markets.loadNews();
  }
  $effect(() => {
    untrack(refresh);
    const i = setInterval(() => { if (!document.hidden) markets.loadQuotes([...rows0, ...markets.trending.slice(0, 24), ...allComm]); }, 60_000);
    return () => clearInterval(i);
  });
  $effect(() => {
    const sec = sector;
    if (!sec) return;
    const syms = SECTORS.find((s) => s.id === sec)!.stocks.map(([x]) => x);
    untrack(() => { markets.loadQuotes(syms); markets.loadConsensus(syms); });
  });

  const nameOf = (s: string) => stockBySymbol.get(s)?.name || markets.consensus[s]?.name || markets.quotes[s]?.name || s;
  const RANK: Record<string, number> = { strong_buy: 0, buy: 1, hold: 2, sell: 3 };

  const stockRows = $derived.by(() => {
    const base = sector ? SECTORS.find((s) => s.id === sector)!.stocks.map(([s]) => s)
      : list === 'mine' ? markets.watchlist.filter((w) => w.kind !== 'commodity').map((w) => w.symbol)
      : rows0;
    let rows = [...new Set(base)].map((s) => ({ s, q: markets.quotes[s], c: markets.consensus[s], n: filter === 'news' || sort === 'consensus' ? markets.mentions(s) : 0 }));
    if (filter === 'news') rows = rows.filter((r) => r.n > 0);
    else if (filter !== 'all') rows = rows.filter((r) => r.c?.rating === filter);
    const by = {
      consensus: (a: typeof rows[0], b: typeof rows[0]) => (RANK[a.c?.rating ?? 'x'] ?? 9) - (RANK[b.c?.rating ?? 'x'] ?? 9) || (a.c?.mean ?? 9) - (b.c?.mean ?? 9),
      change: (a: typeof rows[0], b: typeof rows[0]) => (b.q?.pct ?? -999) - (a.q?.pct ?? -999),
      cap: (a: typeof rows[0], b: typeof rows[0]) => (b.c?.marketCap ?? 0) - (a.c?.marketCap ?? 0),
      name: (a: typeof rows[0], b: typeof rows[0]) => nameOf(a.s).localeCompare(nameOf(b.s)),
    }[sort];
    return rows.sort(by);
  });

  const commRows = $derived.by(() => {
    let rows = COMMODITIES.filter((c) => (group === 'all' || c.group === group) && (clist === 'all' || markets.watched(c.symbol)));
    const r = rows.map((c) => ({ ...c, q: markets.quotes[c.symbol] }));
    return sort === 'name' ? r.sort((a, b) => t(a.name).localeCompare(t(b.name))) : r.sort((a, b) => Math.abs(b.q?.pct ?? 0) - Math.abs(a.q?.pct ?? 0));
  });

  const sectorStats = $derived(SECTORS.map((s) => {
    const syms = s.stocks.map(([x]) => x);
    const rated = syms.filter((x) => markets.consensus[x]?.rating);
    const buy = rated.filter((x) => ['strong_buy', 'buy'].includes(markets.consensus[x]!.rating!)).length;
    const ch = syms.map((x) => markets.quotes[x]?.pct).filter((x): x is number => x != null);
    return { ...s, rated: rated.length, buy, avg: ch.length ? ch.reduce((a, b) => a + b, 0) / ch.length : null };
  }));

  let query = $state('');
  let hits = $state<SearchHit[]>([]);
  let searching = $state(false);
  async function search() {
    if (query.trim().length < 2) { hits = []; return; }
    searching = true;
    try { hits = (await searchSymbols(query.trim())).slice(0, 10); markets.loadQuotes(hits.map((h) => h.symbol)); } catch { hits = []; } finally { searching = false; }
  }
  const kindOf = (type: string) => (/FUTURE/i.test(type) ? 'commodity' : /ETF|FUND/i.test(type) ? 'fund' : 'stock') as 'stock' | 'commodity' | 'fund';
  const FILTERS: ['all' | RatingKey | 'news', string][] = [['all', tk('Tutti')], ['strong_buy', tk('Strong Buy')], ['buy', tk('Buy')], ['hold', tk('Hold')], ['sell', tk('Sell')], ['news', tk('Nelle notizie')]];
</script>

<header class="page">
  <div><h1>{t('Mercati')}</h1><p class="muted">{t('Quotazioni e consenso degli analisti (dato di mercato, non consulenza).')}</p></div>
  <div class="row">
    {#if markets.updated}<span class="faint small">{t('Aggiornato alle {x}', { x: timeIt(markets.updated / 1000) })}</span>{/if}
    <button class="icon-btn" onclick={refresh} aria-label={t('Aggiorna')} title={t('Aggiorna')}><span class="ico" class:spin={markets.busy}><Icon name="refresh" /></span></button>
  </div>
</header>

<TickerTape symbols={tab === 'commodities' ? allComm : markets.trending.slice(0, 24)} />

<div class="bar">
  <div class="seg" role="group" aria-label={t('Sezione')}>
    <button aria-pressed={tab === 'stocks'} onclick={() => setTab('stocks')}>{t('Titoli')}</button>
    <button aria-pressed={tab === 'commodities'} onclick={() => setTab('commodities')}>{t('Materie prime')}</button>
    <button aria-pressed={tab === 'sectors'} onclick={() => setTab('sectors')}>{t('Settori')}</button>
  </div>
  <div class="srch">
    <Icon name="search" size={16} />
    <input type="search" placeholder={t('Ticker o ISIN (AAPL, IT0003132476)…')} bind:value={query} onkeydown={(e) => e.key === 'Enter' && search()} oninput={() => { if (!query) hits = []; }} />
    {#if searching}<span class="faint small">{t('Cerco…')}</span>{/if}
  </div>
</div>

{#if hits.length}
  <section class="card hits">
    {#each hits as h (h.symbol)}
      {@const q = markets.quotes[h.symbol]}
      <div class="hit click" role="button" tabindex="0" onclick={() => markets.openSheet(h.symbol, h.name, kindOf(h.type))} onkeydown={(e) => e.key === 'Enter' && markets.openSheet(h.symbol, h.name, kindOf(h.type))}><Star item={{ symbol: h.symbol, name: h.name, kind: kindOf(h.type) }} /><b>{h.symbol}</b><span class="nm">{h.name}</span><span class="faint">{h.exchange} · {h.type}</span>
        <span class="num">{q ? num(q.price, 2) + ' ' + (q.currency || '') : ''}</span><span class="num {tone(q?.pct)}">{q ? pct(q.pct) : ''}</span></div>
    {/each}
  </section>
{/if}

{#if tab === 'stocks'}
  <div class="head2">
    <h2>{t('Titoli')} <span class="live">LIVE</span></h2>
    {#if sector}<button class="chip on" onclick={() => (sector = null)}>{t(SECTORS.find((s) => s.id === sector)!.name)} <Icon name="x" size={12} /></button>{/if}
  </div>
  <div class="filters">
    <div class="seg">{#each LISTS as [k, l]}<button aria-pressed={list === k && !sector} onclick={() => setList(k)}>{t(l)}</button>{/each}</div>
    <div class="chips">{#each FILTERS as [k, l]}<button class="chip" class:on={filter === k} onclick={() => (filter = k)}>{t(l)}</button>{/each}</div>
    <span class="grow"></span>
    <select bind:value={sort} aria-label={t('Ordina per')}>
      <option value="consensus">{t('Consenso')}</option><option value="change">{t('Variazione %')}</option><option value="cap">{t('Capitalizzazione')}</option><option value="name">{t('Nome')}</option>
    </select>
    <div class="seg icons"><button aria-pressed={layout === 'rows'} onclick={() => { layout = 'rows'; app.saveSetting('mk_layout', 'rows'); }} aria-label={t('Elenco')}><Icon name="rows" size={15} /></button><button aria-pressed={layout === 'grid'} onclick={() => { layout = 'grid'; app.saveSetting('mk_layout', 'grid'); }} aria-label={t('Griglia')}><Icon name="grid" size={15} /></button></div>
  </div>
  {#if markets.consensusBusy}<p class="faint small">{t('Carico il consenso degli analisti…')}</p>{/if}

  {#if !stockRows.length}
    <section class="card empty-c"><p class="muted">{list === 'mine' && !sector ? t('La tua lista è vuota: aggiungi titoli con la stella.') : t('Nessun titolo con questo filtro.')}</p></section>
  {:else if layout === 'rows'}
    <section class="card"><div class="tbl-wrap"><table class="tbl mk" use:mtable>
      <thead><tr><th></th><th>{t('Titolo')}</th><th>{t('Consenso analisti')}</th><th>{t('Ultimo mese')}</th><th class="n">{t('Prezzo')}</th><th class="n">{t('Prezzo obiettivo')}</th><th class="n">{t('Capitalizzazione')}</th></tr></thead>
      <tbody>
        {#each stockRows as r (r.s)}
          <tr class="click" onclick={() => markets.openSheet(r.s, nameOf(r.s), 'stock')}>
            <td class="st"><Star item={{ symbol: r.s, name: nameOf(r.s), kind: 'stock' }} /></td>
            <td><b>{nameOf(r.s)}</b><span class="sub">{r.s}{#if r.n}<span class="tag">{t('{n} notizie', { n: r.n })}</span>{/if}</span></td>
            <td><Rating c={r.c} />{#if r.c?.analysts}<span class="sub">{t('{n} analisti', { n: r.c.analysts })}</span>{/if}</td>
            <td>{#if r.q?.spark?.length}<Sparkline values={r.q.spark} width={120} height={32} />{/if}</td>
            <td class="n num">{#if r.q}{money(r.q.price, r.q.currency || 'USD')}<span class="sub {tone(r.q.pct)}">{pct(r.q.pct)}</span>{:else}<span class="faint">–</span>{/if}</td>
            <td class="n num">{#if r.c?.target && r.q}{money(r.c.target, r.q.currency || 'USD')}<span class="sub {tone(r.c.target - r.q.price)}">{pct((r.c.target / r.q.price - 1) * 100, 1)}</span>{:else}<span class="faint">–</span>{/if}</td>
            <td class="n num">{r.c?.marketCap ? bigMoney(r.c.marketCap) : '–'}</td>
          </tr>
        {/each}
      </tbody>
    </table></div></section>
  {:else}
    <div class="cards">
      {#each stockRows as r (r.s)}
        <div class="card sc click" role="button" tabindex="0" onclick={() => markets.openSheet(r.s, nameOf(r.s), 'stock')} onkeydown={(e) => e.key === 'Enter' && markets.openSheet(r.s, nameOf(r.s), 'stock')}>
          <div class="top"><div><b>{r.s}</b><span class="faint small">{nameOf(r.s)}</span></div><Star item={{ symbol: r.s, name: nameOf(r.s), kind: 'stock' }} /></div>
          <Rating c={r.c} />
          {#if r.q?.spark?.length}<Sparkline values={r.q.spark} width={220} height={44} />{/if}
          <div class="pr">{#if r.q}<b class="num">{money(r.q.price, r.q.currency || 'USD')}</b><span class="num {tone(r.q.pct)}">{pct(r.q.pct)}</span>{/if}</div>
        </div>
      {/each}
    </div>
  {/if}

{:else if tab === 'commodities'}
  <div class="head2"><h2>{t('Materie prime')} <span class="live">LIVE</span></h2><span class="faint small">{t('Contratti futures quotati negli Stati Uniti, in dollari.')}</span></div>
  <div class="filters">
    <div class="seg"><button aria-pressed={clist === 'all'} onclick={() => (clist = 'all')}>{t('Tutte')}</button><button aria-pressed={clist === 'mine'} onclick={() => (clist = 'mine')}>{t('La mia lista')}</button></div>
    <div class="chips"><button class="chip" class:on={group === 'all'} onclick={() => (group = 'all')}>{t('Tutti')}</button>{#each COMMODITY_GROUPS as [k, l]}<button class="chip" class:on={group === k} onclick={() => (group = k)}>{t(l)}</button>{/each}</div>
    <span class="grow"></span>
    <select bind:value={sort} aria-label={t('Ordina per')}><option value="change">{t('Variazione %')}</option><option value="name">{t('Nome')}</option></select>
  </div>
  {#if !commRows.length}
    <section class="card empty-c"><p class="muted">{t('La tua lista è vuota: aggiungi materie prime con la stella.')}</p></section>
  {:else}
    <section class="card"><div class="tbl-wrap"><table class="tbl mk" use:mtable>
      <thead><tr><th></th><th>{t('Materia prima')}</th><th>{t('Gruppo')}</th><th>{t('Ultimo mese')}</th><th class="n">{t('Prezzo')}</th><th class="n">{t('Oggi')}</th></tr></thead>
      <tbody>
        {#each commRows as c (c.symbol)}
          <tr class="click" onclick={() => markets.openSheet(c.symbol, t(c.name), 'commodity')}><td class="st"><Star item={{ symbol: c.symbol, name: t(c.name), kind: 'commodity' }} /></td>
            <td><b>{t(c.name)}</b><span class="sub">{c.symbol} · {c.unit}</span></td>
            <td class="muted">{t(COMMODITY_GROUPS.find((g) => g[0] === c.group)![1])}</td>
            <td>{#if c.q?.spark?.length}<Sparkline values={c.q.spark} width={120} height={32} />{/if}</td>
            <td class="n num">{c.q ? num(c.q.price, 2) : '–'}</td>
            <td class="n num {tone(c.q?.pct)}">{c.q ? pct(c.q.pct) : '–'}</td></tr>
        {/each}
      </tbody>
    </table></div></section>
  {/if}

{:else}
  <div class="head2"><h2>{t('Azioni USA per settore')}</h2></div>
  <p class="muted intro">{t('Le società seguite, raggruppate per attività. Scegli un settore per vedere i titoli e il consenso corrente degli analisti.')}</p>
  <div class="sectors">
    {#each sectorStats as s (s.id)}
      <button class="card sec" onclick={() => { sector = s.id; filter = 'all'; setTab('stocks'); }}>
        <div class="top"><b>{t(s.name)}</b><span class="faint small">{t('{n} titoli', { n: s.stocks.length })}</span></div>
        <p>{t(s.desc)}</p>
        <div class="foot"><span class="small">{s.rated ? t('{a} su {b} con consenso Buy o superiore', { a: s.buy, b: s.rated }) : ''}</span>{#if s.avg != null}<span class="num small {tone(s.avg)}">{t('oggi')} {pct(s.avg)}</span>{/if}</div>
      </button>
    {/each}
  </div>
{/if}

<style>
  .page { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; margin-bottom: 16px; flex-wrap: wrap; }
  .page p { margin-top: 4px; font-size: 13.5px; }
  .row { display: flex; gap: 10px; align-items: center; }
  .small { font-size: 12.5px; }
  .ico { display: grid; place-items: center; }
  .spin { animation: spin 0.9s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .bar { display: flex; gap: 12px; align-items: center; margin-bottom: 16px; flex-wrap: wrap; }
  .srch { flex: 1; min-width: 260px; display: flex; gap: 10px; align-items: center; border: 1px solid var(--line-2); background: var(--surface); border-radius: var(--r); padding: 0 12px; min-height: 42px; color: var(--text-3); }
  .srch:focus-within { border-color: var(--accent); }
  .srch input { flex: 1; border: 0; background: transparent; min-height: 40px; padding: 0; outline: none; box-shadow: none; }
  .hits { padding: 6px 12px; margin-bottom: 16px; }
  .hit { display: grid; grid-template-columns: auto 90px minmax(0, 1fr) auto 120px 70px; gap: 10px; align-items: center; padding: 6px 0; border-bottom: 1px solid var(--line); font-size: 13.5px; }
  .hit:last-child { border-bottom: 0; }
  .hit .nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .hit .num { text-align: right; }
  .head2 { display: flex; align-items: center; gap: 12px; margin: 4px 0 10px; flex-wrap: wrap; }
  .head2 h2 { font-size: 20px; display: flex; align-items: center; gap: 10px; }
  .live { font-size: 10.5px; font-weight: 700; letter-spacing: 0.06em; color: var(--gain); background: color-mix(in oklab, var(--gain-line) 14%, transparent); border-radius: 99px; padding: 2px 8px; }
  .live::before { content: ''; display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: var(--gain-line); margin-right: 6px; vertical-align: 1px; animation: pulse 2s ease-out infinite; }
  @keyframes pulse { 50% { opacity: 0.35; } }
  .filters { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-bottom: 14px; }
  .chips { display: flex; gap: 6px; flex-wrap: wrap; }
  .chip { border: 1px solid var(--line-2); background: var(--surface); color: var(--text-2); border-radius: var(--r-sm); min-height: 32px; padding: 0 12px; font-size: 13px; font-weight: 550; display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
  .chip:hover { color: var(--text); }
  .chip.on { background: var(--text); color: var(--bg); border-color: var(--text); }
  .grow { flex: 1; }
  .seg.icons button { padding: 0 8px; display: grid; place-items: center; }
  .bar .seg { height: 42px; box-sizing: border-box; align-self: center; align-items: stretch; }
  .bar .seg button { min-height: 0; padding: 0 14px; font-size: 13px; }
  .filters .seg, .filters .chip, .filters select { height: 36px; min-height: 36px; box-sizing: border-box; }
  .filters .seg { align-self: center; align-items: stretch; }
  .filters .seg button { min-height: 0; }
  .filters select { padding-top: 0; padding-bottom: 0; }
  .mk td { vertical-align: middle; }
  .click { cursor: pointer; }
  .hit.click:hover, .sc.click:hover { background: var(--surface-2); }
  .sc.click:focus-visible, .hit.click:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .mk .st { width: 36px; padding-right: 0; }
  .sub { display: block; font-size: 12px; color: var(--text-3); margin-top: 2px; }
  .sub .tag { margin-left: 6px; }
  .n { text-align: right; }
  tr.click { cursor: pointer; }
  .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 12px; }
  .sc { padding: 14px; display: grid; gap: 8px; }
  .sc .top, .sec .top { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
  .sc .top div { display: grid; }
  .pr { display: flex; justify-content: space-between; align-items: baseline; }
  .intro { max-width: 80ch; margin-bottom: 14px; font-size: 14px; }
  .sectors { display: grid; grid-template-columns: repeat(auto-fill, minmax(380px, 1fr)); gap: 12px; }
  .sec { text-align: left; padding: 16px 18px; display: grid; gap: 8px; color: inherit; cursor: pointer; font: inherit; }
  .sec:hover { border-color: var(--line-2); background: var(--surface-2); }
  .sec p { color: var(--text-2); font-size: 13px; line-height: 1.5; display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
  .sec .foot { display: flex; justify-content: space-between; color: var(--text-2); font-weight: 600; }
  .empty-c { padding: 28px; text-align: center; }
</style>
