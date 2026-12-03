<script lang="ts">
  import { t, tk } from '../i18n/index.svelte';
  import { app } from '../stores/app.svelte';
  import { dateIt, money, num, pct, qty as fmtQty, tone } from '../core/format';
  import { today, toEur } from '../core/engine';
  import { annualCosts, terOf } from '../core/costs';
  import { costsByYear } from '../core/period';
  import { taxBag } from '../core/taxbag';
  import { simulateSell } from '../core/sell';
  import { rebalance } from '../core/rebalance';
  import { aggregate, holdingsExposure, overlap, type FundProfile } from '../core/lookthrough';
  import { byYear, nextEvents, trailing12, type DivEvent } from '../core/dividends';
  import { dividendEvents, fundProfiles } from '../market/analysis';
  import Icon from '../ui/Icon.svelte';
  import Invest from './Invest.svelte';

  type Tab = 'costs' | 'sell' | 'rebalance' | 'exposure' | 'dividends';
  const TABS: [Tab, string][] = [['costs', tk('Costi')], ['sell', tk('Simula una vendita')], ['rebalance', tk('Ribilanciamento')], ['exposure', tk('Esposizione')], ['dividends', tk('Dividendi')]];
  let tab = $state<Tab>((app.settings.analysis_tab as Tab) || 'costs');
  function setTab(x: Tab) { tab = x; app.saveSetting('analysis_tab', x); }

  const r = $derived(app.result);
  const cur = $derived(app.displayCurrency);
  const D = (v: number) => app.disp(v);
  const isStock = (ty: string | null | undefined) => /azion|equity|stock/i.test(ty || '');

  const yearly = $derived(annualCosts(r));
  const cby = $derived(costsByYear(r));
  const paidFees = $derived(cby.reduce((s, c) => s + c.tradeFees + c.fees, 0));
  const paidTaxes = $derived(cby.reduce((s, c) => s + c.taxes, 0));
  const terRows = $derived(r.positions.map((p) => { const ter = terOf(p.inst); return { p, ter, year: ter != null ? (p.value * ter) / 100 : null }; }).sort((a, b) => (b.year ?? -1) - (a.year ?? -1)));

  const bag = $derived(taxBag(r, app.splits));
  let sellKey = $state('');
  let sellQty = $state('');
  let sellPrice = $state('');
  let sellFee = $state(app.settings.invest_fee || '0');
  const sp = $derived(r.positions.find((p) => p.key === sellKey) ?? r.positions[0] ?? null);
  $effect(() => { if (sp && !sellKey) sellKey = sp.key; });
  const pnum = (s: string) => { const v = parseFloat(String(s).replace(',', '.')); return Number.isFinite(v) ? v : null; };
  const sim = $derived(sp ? simulateSell({ qty: Math.min(sp.qty, pnum(sellQty) ?? sp.qty), price: pnum(sellPrice) ?? sp.price, avg: sp.avg, fee: pnum(sellFee) ?? 0,
    isEtf: !isStock(sp.inst?.type), rate: app.taxRate, credits: bag.credits, year: new Date().getFullYear() }) : null);

  const targets = $derived.by<Record<string, number>>(() => { try { return JSON.parse(app.settings.target_alloc || '{}'); } catch { return {}; } });
  let rebCash = $state('0');
  let rebFee = $state(app.settings.invest_fee || '0');
  let rebSell = $state(false);
  let investOpen = $state(false);
  const rebItems = $derived(r.positions.filter((p) => p.symbol && targets[p.symbol] != null).map((p) => ({ key: p.symbol!, name: p.name, price: p.price, value: p.value, target: targets[p.symbol!] })));
  const reb = $derived(rebItems.length ? rebalance(rebItems, pnum(rebCash) ?? 0, pnum(rebFee) ?? 0, rebSell) : null);
  const driftNow = $derived(reb ? reb.lines.reduce((s, l) => s + Math.abs(l.now - l.target), 0) / 2 : 0);
  const rebTax = $derived(reb ? reb.lines.filter((l) => l.shares < 0).reduce((s, l) => {
    const p = r.positions.find((x) => x.symbol === l.key)!;
    return s + simulateSell({ qty: -l.shares, price: l.price, avg: p.avg, fee: pnum(rebFee) ?? 0, isEtf: !isStock(p.inst?.type), rate: app.taxRate, credits: bag.credits, year: new Date().getFullYear() }).tax;
  }, 0) : 0);

  const funds = $derived(r.positions.filter((p) => p.inst?.isin && !isStock(p.inst?.type)));
  let profiles = $state<Record<string, FundProfile | null> | null>(null);
  let loading = $state<number | null>(null);
  async function loadProfiles() {
    if (loading != null) return;
    loading = 0;
    let stored = {};
    try { stored = JSON.parse(app.settings.lookthrough || '{}'); } catch {}
    try { profiles = await fundProfiles(funds.map((p) => p.inst!.isin!), stored, (v) => app.saveSetting('lookthrough', JSON.stringify(v)), (n) => (loading = n)); }
    finally { loading = null; }
  }
  $effect(() => { if (tab === 'exposure' && !profiles && funds.length) loadProfiles(); });
  const totalHold = $derived(r.positions.reduce((s, p) => s + p.value, 0) || 1);
  const covered = $derived(profiles ? funds.filter((p) => profiles![p.inst!.isin!]) : []);
  const coverPct = $derived((covered.reduce((s, p) => s + p.value, 0) / totalHold) * 100);
  const items = (k: 'countries' | 'sectors' | 'holdings') => covered.map((p) => ({ weight: (p.value / totalHold) * 100, list: profiles![p.inst!.isin!]![k] }));
  const stocksPct = $derived((r.positions.filter((p) => isStock(p.inst?.type)).reduce((s, p) => s + p.value, 0) / totalHold) * 100);
  const countries = $derived(profiles ? aggregate(items('countries')) : []);
  const sectors = $derived(profiles ? aggregate(items('sectors')) : []);
  const holdings = $derived(profiles ? holdingsExposure(items('holdings')).slice(0, 15) : []);
  const pairs = $derived.by(() => {
    const out: { a: string; b: string; v: number }[] = [];
    for (let i = 0; i < covered.length; i++) for (let j = i + 1; j < covered.length; j++) {
      const A = covered[i], B = covered[j];
      out.push({ a: A.symbol || A.name, b: B.symbol || B.name, v: overlap(profiles![A.inst!.isin!]!.holdings, profiles![B.inst!.isin!]!.holdings) });
    }
    return out.sort((x, y) => y.v - x.v);
  });
  const short = (s: string | null) => (s || '').replace(/\.[A-Z]+$/, '');

  const received = $derived(byYear(r.txs));
  const maxMonth = $derived(Math.max(1, ...received.flatMap((y) => y.months)));
  let divs = $state<Record<string, DivEvent[]> | null>(null);
  $effect(() => {
    if (tab !== 'dividends' || divs) return;
    const syms = r.positions.filter((p) => p.symbol).map((p) => p.symbol!);
    Promise.all(syms.map(async (s) => [s, await dividendEvents(s)] as const)).then((x) => (divs = Object.fromEntries(x)));
  });
  const eur = (v: number, sym: string) => { const p = r.positions.find((x) => x.symbol === sym); return toEur(v, p?.inst ? app.currencyOf(p.inst) : 'EUR', app.market, null); };
  const payers = $derived(divs ? r.positions.filter((p) => p.symbol && divs![p.symbol]?.length) : []);
  const forward = $derived(payers.reduce((s, p) => s + eur(trailing12(divs![p.symbol!], today()), p.symbol!) * p.qty, 0));
  const upcoming = $derived(payers.flatMap((p) => nextEvents(divs![p.symbol!], today(), 365).map((e) => ({ name: p.name, sym: p.symbol!, date: e.date, per: eur(e.amount, p.symbol!), total: eur(e.amount, p.symbol!) * p.qty }))).sort((a, b) => (a.date < b.date ? -1 : 1)));
  const last12 = $derived(r.txs.filter((x) => x.kind === 'dividend' && x.date > new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10)).reduce((s, x) => s + x.amount, 0));
  const MONTHS = ['G', 'F', 'M', 'A', 'M', 'G', 'L', 'A', 'S', 'O', 'N', 'D'];
</script>

<header class="page">
  <div><h1>{t('Analisi')}</h1><p class="muted">{t('Costi reali, vendite simulate, ribilanciamento, esposizione per paese e settore, dividendi.')}</p></div>
  <div class="seg" role="group" aria-label={t('Analisi')}>
    {#each TABS as [id, label]}<button aria-pressed={tab === id} onclick={() => setTab(id)}>{t(label)}</button>{/each}
  </div>
</header>

{#if !r.positions.length && tab !== 'dividends' && tab !== 'costs'}
  <div class="card pad muted">{t('Nessuna posizione aperta.')} <a href="#/import">{t('Importa un estratto conto')}</a></div>
{:else if tab === 'costs'}
  <div class="stack">
    <div class="kpis">
      <div><span>{t('Commissioni pagate')}</span><b class="num">{money(D(paidFees), cur)}</b><em>{t('operazioni, canoni e spese')}</em></div>
      <div><span>{t('Imposte pagate')}</span><b class="num">{money(D(paidTaxes), cur)}</b><em>{t('bollo, ritenute e altre imposte')}</em></div>
      <div><span>{t('Costo annuo stimato')}</span><b class="num">{money(D(yearly.total), cur)}</b><em>{pct(yearly.pct, 2, false)} {t('del portafoglio')}</em></div>
      <div><span>{t('Di cui TER dei fondi')}</span><b class="num">{money(D(yearly.ter), cur)}</b><em>{t('bollo {x}', { x: money(D(yearly.stamp), cur) })}</em></div>
    </div>
    {#if yearly.missing}<div class="banner warn"><Icon name="info" /><div>{t('Per alcuni titoli manca il TER: inseriscilo in Strumenti per un costo annuo preciso.')} <a href="#/instruments">{t('Apri Strumenti')}</a></div></div>{/if}
    <section class="card">
      <div class="card-h"><h2>{t('Costo dei fondi per titolo')}</h2><span class="hint">{t('TER applicato al valore attuale. Su 10 anni a valore costante.')}</span></div>
      <table class="at">
        <thead><tr><th>{t('Strumento')}</th><th class="n">{t('Valore')}</th><th class="n">{t('TER %')}</th><th class="n">{t('Ogni anno')}</th><th class="n">{t('In 10 anni')}</th></tr></thead>
        <tbody>{#each terRows as x}<tr><td><b>{x.p.name}</b><span class="sub">{x.p.symbol || ''}</span></td><td class="n num">{money(D(x.p.value), cur, 0)}</td>
          <td class="n num">{x.ter != null ? num(x.ter, 2) : '–'}</td><td class="n num">{x.year != null ? money(D(x.year), cur) : '–'}</td><td class="n num">{x.year != null ? money(D(x.year * 10), cur, 0) : '–'}</td></tr>{/each}</tbody>
      </table>
    </section>
    {#if cby.length}
      <section class="card">
        <div class="card-h"><h2>{t('Costi e proventi per anno')}</h2></div>
        <table class="at">
          <thead><tr><th>{t('Anno')}</th><th class="n">{t('Commissioni operazioni')}</th><th class="n">{t('Canoni e spese')}</th><th class="n">{t('Imposte')}</th><th class="n">{t('Dividendi')}</th><th class="n">{t('Interessi')}</th></tr></thead>
          <tbody>{#each cby as c}<tr><td>{c.year}</td><td class="n num">{money(D(c.tradeFees), cur)}</td><td class="n num">{money(D(c.fees), cur)}</td><td class="n num">{money(D(c.taxes), cur)}</td><td class="n num up">{money(D(c.dividends), cur)}</td><td class="n num">{money(D(c.interest), cur)}</td></tr>{/each}</tbody>
        </table>
      </section>
    {/if}
  </div>

{:else if tab === 'sell' && sp && sim}
  <div class="split">
    <section class="card form">
      <h3>{t('Cosa vendi')}</h3>
      <label class="fld"><span class="label">{t('Titolo')}</span>
        <select bind:value={sellKey} onchange={() => { sellQty = ''; sellPrice = ''; }}>{#each r.positions as p}<option value={p.key}>{p.name}</option>{/each}</select></label>
      <div class="trio">
        <label class="fld"><span class="label">{t('Quantità')}</span><input type="text" inputmode="decimal" bind:value={sellQty} placeholder={fmtQty(sp.qty)} /><span class="hint">{t('In portafoglio: {q}', { q: fmtQty(sp.qty) })}</span></label>
        <label class="fld"><span class="label">{t('Prezzo')} (€)</span><input type="text" inputmode="decimal" bind:value={sellPrice} placeholder={num(sp.price, 2)} /><span class="hint">{t('Prezzo medio di carico {x}', { x: money(sp.avg, 'EUR') })}</span></label>
        <label class="fld"><span class="label">{t('Commissione')} (€)</span><input type="text" inputmode="decimal" bind:value={sellFee} /></label>
      </div>
      <p class="hint">{isStock(sp.inst?.type) ? t('Azione: le plusvalenze si compensano con le minusvalenze ancora valide.') : t('ETF: la plusvalenza è reddito di capitale e non usa le minusvalenze; una minusvalenza invece va nello zainetto.')}</p>
    </section>
    <section class="card res">
      <div class="rr"><span>{t('Controvalore')}</span><b class="num">{money(sim.gross, 'EUR')}</b></div>
      <div class="rr"><span>{t('Costo di carico')}</span><b class="num">{money(sim.cost, 'EUR')}</b></div>
      <div class="rr"><span>{sim.pl >= 0 ? t('Plusvalenza') : t('Minusvalenza')}</span><b class="num {tone(sim.pl)}">{money(sim.pl, 'EUR', 2, true)}</b></div>
      {#if sim.used > 0}<div class="rr"><span>{t('Minusvalenze recuperate')}</span><b class="num up">{money(sim.used, 'EUR')}</b></div>{/if}
      <div class="rr"><span>{t('Imposta stimata al {x}', { x: pct(app.taxRate, 0, false) })}</span><b class="num down">{money(-sim.tax, 'EUR', 2, true)}</b></div>
      <div class="rr tot"><span>{t('Netto incassato')}</span><b class="num">{money(sim.net, 'EUR')}</b></div>
      {#if sim.newCredit > 0}<div class="banner"><Icon name="info" /><div>{t('Genera una minusvalenza di {x}, compensabile fino al 31/12/{y}.', { x: money(sim.newCredit, 'EUR'), y: sim.creditExpires })}</div></div>{/if}
      <p class="hint">{t('Stima con prezzo medio ponderato e aliquota del portafoglio. I titoli di Stato hanno un’aliquota agevolata non considerata qui.')}</p>
    </section>
  </div>

{:else if tab === 'rebalance'}
  {#if !reb}
    <div class="card pad"><p class="muted">{t('Imposta prima l’allocazione obiettivo dei tuoi titoli.')}</p><button class="btn primary" onclick={() => (investOpen = true)}>{t('Imposta gli obiettivi')}</button></div>
  {:else}
    <div class="stack">
      <section class="card bar">
        <label class="fld"><span class="label">{t('Liquidità da investire')} (€)</span><input type="text" inputmode="decimal" bind:value={rebCash} /></label>
        <label class="fld"><span class="label">{t('Commissione per ordine')} (€)</span><input type="text" inputmode="decimal" bind:value={rebFee} /></label>
        <label class="chk"><input type="checkbox" bind:checked={rebSell} /><span><b>{t('Consenti vendite')}</b><span class="hint">{t('Vende i titoli sopra obiettivo, con stima delle imposte.')}</span></span></label>
        <button class="btn" onclick={() => (investOpen = true)}>{t('Modifica obiettivi')}</button>
      </section>
      <section class="card">
        <table class="at">
          <thead><tr><th>{t('Strumento')}</th><th class="n">{t('Attuale')}</th><th class="n">{t('Obiettivo')}</th><th class="n">{t('Operazione')}</th><th class="n">{t('Importo')}</th><th class="n">{t('Dopo')}</th></tr></thead>
          <tbody>{#each reb.lines as l}<tr><td><b>{l.name}</b><span class="sub">{l.key}</span></td><td class="n num">{num(l.now, 1)}%</td><td class="n num">{num(l.target, 1)}%</td>
            <td class="n num">{#if l.shares > 0}<span class="up">{t('Compra {n}', { n: l.shares })}</span>{:else if l.shares < 0}<span class="down">{t('Vendi {n}', { n: -l.shares })}</span>{:else}<span class="faint">–</span>{/if}</td>
            <td class="n num">{l.shares ? money(Math.abs(l.amount), 'EUR', 0) : ''}</td><td class="n num">{num(l.after, 1)}%</td></tr>{/each}</tbody>
        </table>
        <div class="foot">
          <span>{t('Scostamento dall’obiettivo: {a} → {b}', { a: pct(driftNow, 1, false), b: pct(reb.drift, 1, false) })}</span>
          <span>{t('Commissioni {f} · resto {l}', { f: money(reb.fees, 'EUR'), l: money(reb.left, 'EUR') })}</span>
          {#if rebTax > 0}<span class="down">{t('Imposte stimate sulle vendite {x}', { x: money(rebTax, 'EUR') })}</span>{/if}
        </div>
      </section>
    </div>
  {/if}
  <Invest bind:open={investOpen} />

{:else if tab === 'exposure'}
  <div class="stack">
    {#if !funds.length}<div class="card pad muted">{t('Nessun ETF con ISIN in portafoglio.')}</div>
    {:else if loading != null}<div class="card pad muted">{t('Leggo la composizione dei fondi da justETF… {a} di {b}', { a: loading, b: funds.length })}</div>
    {:else if profiles && !covered.length}<div class="card pad muted">{t('Composizione non disponibile per i tuoi fondi.')} <button class="btn sm" onclick={() => { profiles = null; loadProfiles(); }}>{t('Riprova')}</button></div>
    {:else if profiles}
      <p class="hint">{t('Fonte justETF: per ogni fondo i primi paesi e settori e le prime 10 partecipazioni; il resto è in “Altri”. Dati su {x} del portafoglio{s}.', { x: pct(coverPct, 0, false), s: stocksPct > 0.5 ? t('; le azioni singole ({y}) sono escluse', { y: pct(stocksPct, 0, false) }) : '' })}</p>
      <div class="grid3">
        {#each [{ title: t('Paesi'), list: countries }, { title: t('Settori'), list: sectors }] as { title, list }}
          <section class="card ex"><h3>{title}</h3>
            {#each list as e}<div class="er"><span class="n">{e.name || t('Altri')}</span><i class="eb"><i style="width:{Math.min(100, e.pct)}%" class:o={!e.name}></i></i><b class="num">{num(e.pct, 1)}%</b></div>{/each}
          </section>
        {/each}
        <section class="card ex"><h3>{t('Prime partecipazioni')}</h3>
          {#each holdings as h}<div class="er"><span class="n" title={h.isin}>{h.name}{#if h.funds > 1} <span class="faint">· {t('in {n} fondi', { n: h.funds })}</span>{/if}</span><b class="num">{num(h.pct, 2)}%</b></div>{/each}
        </section>
      </div>
      {#if pairs.length}
        <section class="card">
          <div class="card-h"><h2>{t('Sovrapposizione tra fondi')}</h2><span class="hint">{t('Peso in comune tra le prime 10 partecipazioni di ogni coppia.')}</span></div>
          <table class="at"><tbody>{#each pairs as p}<tr><td><b>{short(p.a)}</b> · <b>{short(p.b)}</b></td><td class="n"><i class="eb w"><i style="width:{Math.min(100, p.v * 2)}%"></i></i></td><td class="n num">{num(p.v, 1)}%</td></tr>{/each}</tbody></table>
        </section>
      {/if}
      <div><button class="btn sm" onclick={() => { app.saveSetting('lookthrough', '{}'); profiles = null; loadProfiles(); }}><Icon name="refresh" size={14} />{t('Aggiorna i dati')}</button></div>
    {/if}
  </div>

{:else if tab === 'dividends'}
  <div class="stack">
    <div class="kpis">
      <div><span>{t('Incassati negli ultimi 12 mesi')}</span><b class="num up">{money(D(last12), cur)}</b></div>
      <div><span>{t('Rendita annua stimata')}</span><b class="num">{divs ? money(D(forward), cur) : '…'}</b><em>{t('dividendi dell’ultimo anno × quote attuali')}</em></div>
      <div><span>{t('Rendimento da dividendi')}</span><b class="num">{divs && r.valueHoldings ? pct((forward / r.valueHoldings) * 100, 2, false) : '–'}</b><em>{t('sul valore dei titoli')}</em></div>
    </div>
    {#if received.length}
      <section class="card">
        <div class="card-h"><h2>{t('Dividendi incassati')}</h2></div>
        <div class="years">{#each received as y}
          <div class="yr"><b>{y.year}</b><div class="mo">{#each y.months as v, i}<i title={`${MONTHS[i]} · ${money(v, 'EUR')}`}><i style="height:{(v / maxMonth) * 100}%"></i></i>{/each}</div><b class="num">{money(D(y.total), cur)}</b></div>
        {/each}</div>
      </section>
    {/if}
    <section class="card">
      <div class="card-h"><h2>{t('Prossimi stacchi stimati')}</h2><span class="hint">{t('Ricavati dalla frequenza e dagli importi degli ultimi stacchi: le date ufficiali le pubblica l’emittente.')}</span></div>
      {#if !divs}<p class="pad muted">{t('Carico lo storico dei dividendi…')}</p>
      {:else if !upcoming.length}<p class="pad muted">{t('Nessun titolo in portafoglio distribuisce dividendi.')}</p>
      {:else}
        <table class="at"><thead><tr><th>{t('Data stimata')}</th><th>{t('Strumento')}</th><th class="n">{t('Per quota')}</th><th class="n">{t('Totale stimato')}</th></tr></thead>
          <tbody>{#each upcoming as u}<tr><td class="num">{dateIt(u.date)}</td><td><b>{u.name}</b><span class="sub">{u.sym}</span></td><td class="n num">{money(u.per, 'EUR', 4)}</td><td class="n num up">{money(D(u.total), cur)}</td></tr>{/each}</tbody></table>
      {/if}
    </section>
  </div>
{/if}

<style>
  .page { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; margin-bottom: 20px; flex-wrap: wrap; }
  .page p { margin-top: 4px; font-size: 13.5px; }
  .pad { padding: 24px; display: grid; gap: 12px; justify-items: start; }
  .pad p { margin: 0; }
  .stack { display: grid; gap: 16px; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1px; background: var(--line); border: 1px solid var(--line); border-radius: var(--r-lg); overflow: hidden; }
  .kpis > div { display: grid; gap: 4px; padding: 16px 18px; background: var(--surface); align-content: start; }
  .kpis span { font-size: 12.5px; color: var(--text-2); } .kpis b { font-size: 24px; font-weight: 680; letter-spacing: -0.02em; } .kpis em { font-style: normal; font-size: 12px; color: var(--text-3); }
  .at { width: 100%; border-collapse: collapse; font-size: 13.5px; }
  .at th { text-align: left; font-size: 12px; font-weight: 600; color: var(--text-2); padding: 10px 12px; border-bottom: 1px solid var(--line); }
  .at td { padding: 10px 12px; border-bottom: 1px solid var(--line); }
  .at tr:last-child td { border-bottom: 0; }
  .at th:first-child, .at td:first-child { padding-left: 20px; } .at th:last-child, .at td:last-child { padding-right: 20px; }
  .at .n { text-align: right; white-space: nowrap; }
  .at .sub { display: block; font-size: 12px; color: var(--text-3); }
  .split { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; align-items: start; }
  .form { padding: 20px; display: grid; gap: 14px; }
  .form h3 { margin: 0; font-size: 14px; }
  .fld { display: grid; gap: 6px; align-content: start; min-width: 0; } .fld input, .fld select { min-height: 36px; width: 100%; min-width: 0; box-sizing: border-box; }
  .trio { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; align-items: start; }
  .res { padding: 8px 20px 18px; display: grid; }
  .rr { display: flex; justify-content: space-between; gap: 12px; padding: 11px 0; border-bottom: 1px solid var(--line); font-size: 14px; }
  .rr b { font-weight: 650; }
  .rr.tot { border-bottom: 0; font-size: 16px; } .rr.tot b { font-size: 20px; }
  .res .banner { margin: 6px 0 8px; } .res .hint { margin: 6px 0 0; }
  .bar { display: flex; gap: 18px; align-items: flex-end; padding: 16px 20px; flex-wrap: wrap; }
  .bar .fld input { width: 150px; text-align: right; }
  .chk { display: flex; gap: 10px; align-items: flex-start; font-size: 13px; flex: 1; min-width: 240px; }
  .chk > span { display: grid; gap: 2px; } .chk input { margin-top: 3px; }
  .foot { display: flex; gap: 8px 24px; flex-wrap: wrap; padding: 12px 20px; border-top: 1px solid var(--line); font-size: 13px; color: var(--text-2); }
  .grid3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; align-items: start; }
  .ex { padding: 16px 18px; display: grid; gap: 8px; }
  .ex h3 { margin: 0 0 4px; font-size: 14px; }
  .er { display: grid; grid-template-columns: minmax(0, 1fr) 70px 56px; gap: 10px; align-items: center; font-size: 13px; }
  .ex:last-child .er { grid-template-columns: minmax(0, 1fr) 56px; }
  .er .n { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .er b { text-align: right; font-weight: 600; }
  .eb { display: block; height: 6px; border-radius: 99px; background: var(--surface-3); overflow: hidden; }
  .eb > i { display: block; height: 100%; background: var(--accent); border-radius: 99px; }
  .eb > i.o { background: var(--text-3); }
  .eb.w { width: 160px; display: inline-block; vertical-align: middle; }
  .years { display: grid; gap: 4px; padding: 6px 20px 16px; }
  .yr { display: grid; grid-template-columns: 56px minmax(0, 1fr) 110px; gap: 14px; align-items: end; padding: 8px 0; border-bottom: 1px solid var(--line); }
  .yr:last-child { border-bottom: 0; }
  .yr > b:last-child { text-align: right; font-weight: 650; }
  .mo { display: grid; grid-template-columns: repeat(12, 1fr); gap: 4px; height: 36px; align-items: end; }
  .mo > i { display: flex; align-items: flex-end; height: 100%; background: var(--surface-2, var(--surface-3)); border-radius: 3px; overflow: hidden; }
  .mo > i > i { display: block; width: 100%; background: var(--gain-line, var(--accent)); }
  @media (max-width: 960px) { .split, .grid3 { grid-template-columns: 1fr; } .trio { grid-template-columns: 1fr 1fr; } }
</style>
