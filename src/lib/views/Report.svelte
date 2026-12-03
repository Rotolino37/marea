<script lang="ts">
  import { onDestroy } from 'svelte';
  import { t, tk } from '../i18n/index.svelte';
  import { app } from '../stores/app.svelte';
  import { compact, dateIt, money, num, pct, qty, tone } from '../core/format';
  import { today } from '../core/engine';
  import { annualCosts } from '../core/costs';
  import { costsByYear, inPeriod, periodRange, periodStats, type PeriodKey } from '../core/period';
  import { loadPlan, moneyWeighted, planAll } from '../core/planParams';
  import { privacy } from '../core/privacy.svelte';
  import { taxBag } from '../core/taxbag';
  import { KIND_LABEL } from '../core/types';
  import Composition from '../ui/Composition.svelte';
  import Icon from '../ui/Icon.svelte';
  import LineChart from '../ui/LineChart.svelte';
  import Logo from '../ui/Logo.svelte';
  import PortfolioChart from '../ui/PortfolioChart.svelte';
  import Returns from '../ui/Returns.svelte';

  const SECTIONS = [
    ['summary', tk('Sintesi')], ['chart', tk('Andamento')], ['composition', tk('Composizione')], ['positions', tk('Posizioni')],
    ['fire', tk('Libertà finanziaria')], ['pac', tk('PAC')], ['goal', tk('Obiettivo')], ['returns', tk('Rendimenti')],
    ['tax', tk('Fiscalità')], ['costs', tk('Costi e dividendi')], ['movements', tk('Movimenti')],
  ] as const;
  type Sec = (typeof SECTIONS)[number][0];
  interface Opts { on: Sec[]; period: PeriodKey; hide: boolean }
  const DEF: Opts = { on: SECTIONS.map((s) => s[0]).filter((s) => s !== 'movements'), period: 'all', hide: false };
  function loadOpts(): Opts { try { return { ...DEF, ...JSON.parse(app.settings.report_opts || '{}') }; } catch { return { ...DEF }; } }
  let o = $state<Opts>(loadOpts());
  $effect(() => { app.saveSetting('report_opts', JSON.stringify(o)); });
  const has = (s: Sec) => o.on.includes(s);
  function toggle(s: Sec) { o.on = has(s) ? o.on.filter((x) => x !== s) : SECTIONS.map((x) => x[0]).filter((x) => x === s || o.on.includes(x)); }

  const wasPrivate = privacy.on;
  $effect(() => { privacy.on = o.hide || wasPrivate; });
  onDestroy(() => { privacy.on = wasPrivate; });

  const r = $derived(app.result);
  const cur = $derived(app.displayCurrency);
  const D = (v: number) => app.disp(v);
  const years = $derived([...new Set(r.txs.map((x) => +x.date.slice(0, 4)))].sort((a, b) => b - a));
  const per = $derived(periodRange(o.period));
  const ps = $derived(periodStats(r, per));
  const perLabel = $derived(o.period === 'all' ? t('dall’inizio') : o.period === 'ytd' ? t('da inizio anno') : o.period === '12m' ? t('ultimi 12 mesi') : t('anno {y}', { y: o.period.slice(1) }));
  const accName = $derived(app.account === 'all' ? (app.accounts.length > 1 ? t('Tutti i conti') : app.accounts[0]?.name || '') : app.accounts.find((a) => a.id === app.account)?.name || '');
  const mwr = $derived(moneyWeighted(r));
  const pts = $derived.by(() => {
    const s = r.series.filter((p) => inPeriod(per, p.d));
    return cur === 'EUR' ? s : s.map((p) => { const value = app.disp(p.value, p.d), invested = app.disp(p.invested, p.d); return { ...p, value, invested, gain: value - invested }; });
  });
  const yearX = (d: string) => 1970 + Date.parse(d) / (365.25 * 864e5);
  const pctTicks = $derived.by(() => {
    if (pts.length < 2) return [];
    const a = pts[0].d, b = pts[pts.length - 1].d, months = (Date.parse(b) - Date.parse(a)) / (30.44 * 864e5);
    const every = months > 30 ? 12 : months > 14 ? 6 : months > 6 ? 3 : 1;
    const out: { x: number; l: string }[] = [];
    for (let y = +a.slice(0, 4), m = 0; ; m += every) {
      const yy = y + Math.floor(m / 12), mm = m % 12, d = `${yy}-${String(mm + 1).padStart(2, '0')}-01`;
      if (d > b) break;
      if (d >= a) out.push({ x: yearX(d), l: every === 12 ? String(yy) : `${String(mm + 1).padStart(2, '0')}/${String(yy).slice(2)}` });
    }
    return out;
  });
  const pctPts = $derived(pts.filter((p) => p.invested > 0).map((p) => [yearX(p.d), (p.gain / p.invested) * 100] as [number, number]));

  const plan = $derived(loadPlan(app.settings.plan));
  const pa = $derived(r.txs.length ? planAll(plan.p, r, app.taxRate) : null);
  const fireEnd = $derived(pa ? Math.min(plan.p.horizon, Math.max(plan.p.targetAge, pa.scen[1].fireAge ?? plan.p.targetAge) + 12) : 0);
  const clip = <T extends { age: number }>(rows: T[]) => rows.filter((x) => x.age <= fireEnd);
  const defaults = (...k: (keyof typeof plan.p)[]) => k.every((x) => !plan.custom.has(x));

  const bag = $derived(taxBag(r, app.splits));
  const realizedIn = $derived(bag.events.filter((e) => inPeriod(per, e.date)));
  const yearly = $derived(annualCosts(r));
  const cby = $derived(costsByYear(r).filter((c) => o.period === 'all' || (per.from ? c.year >= +per.from.slice(0, 4) : true) && c.year <= +per.to.slice(0, 4)));
  const moves = $derived([...ps.txs].sort((a, b) => (a.date < b.date ? 1 : -1)));
  const C = { a: 'var(--accent)', inv: 'var(--invested)', need: 'var(--loss-line)', gain: 'var(--gain-line)', c2: 'var(--c2)' };
</script>

<header class="page noprint">
  <div><h1>{t('Report')}</h1><p class="muted">{t('Scegli cosa includere, poi stampalo o salvalo in PDF.')}</p></div>
  <button class="btn primary" onclick={() => window.print()} disabled={!r.txs.length}><Icon name="print" size={16} />{t('Stampa o salva PDF')}</button>
</header>

<section class="card filters noprint">
  <div class="fs">
    <span class="label">{t('Sezioni')}</span>
    <div class="chips">
      {#each SECTIONS as [id, label]}<button class="chip" aria-pressed={has(id)} onclick={() => toggle(id)}>{#if has(id)}<Icon name="check" size={13} />{/if}{t(label)}</button>{/each}
    </div>
  </div>
  <div class="fr">
    <label class="f"><span class="label">{t('Periodo')}</span>
      <select bind:value={o.period}>
        <option value="all">{t('Dall’inizio')}</option><option value="ytd">{t('Da inizio anno')}</option><option value="12m">{t('Ultimi 12 mesi')}</option>
        {#each years as y}<option value={`y${y}`}>{y}</option>{/each}
      </select></label>
    {#if app.accounts.length > 1}
      <label class="f"><span class="label">{t('Conto')}</span>
        <select value={String(app.account)} onchange={(e) => (app.account = e.currentTarget.value === 'all' ? 'all' : +e.currentTarget.value)}>
          <option value="all">{t('Tutti i conti')}</option>{#each app.accounts as a}<option value={String(a.id)}>{a.name}</option>{/each}
        </select></label>
    {/if}
    <label class="tg"><input type="checkbox" bind:checked={o.hide} /><span><b>{t('Nascondi gli importi')}</b><span class="hint">{t('Solo percentuali: utile da condividere.')}</span></span></label>
  </div>
</section>

{#if !r.txs.length}
  <div class="card pad muted">{t('Nessun dato da riportare.')} <a href="#/import">{t('Importa un estratto conto')}</a></div>
{:else}
  <article class="paper">
    <header class="cover">
      <span class="brand"><Logo size={24} />Marea</span>
      <div>
        <h1>{t('Report del portafoglio')}</h1>
        <p>{accName ? `${accName} · ` : ''}{perLabel} · {t('generato il {d}', { d: dateIt(today()) })}</p>
      </div>
    </header>

    {#if has('summary')}
      <section class="pb">
        <div class="kpis">
          {#if !o.hide}
            <div><span>{t('Valore attuale')}</span><b class="num">{money(D(r.value), cur, 0)}</b></div>
            <div><span>{t('Versato netto')}</span><b class="num">{money(D(r.invested), cur, 0)}</b></div>
          {/if}
          <div><span>{t('Guadagno lordo')}</span><b class="num {tone(r.gain)}">{o.hide ? pct(r.gainPct) : money(D(r.gain), cur, 0, true)}</b>{#if !o.hide}<em class={tone(r.gain)}>{pct(r.gainPct)}</em>{/if}</div>
          <div><span>{t('Rendimento annuo')}</span><b class="num {tone(mwr ?? 0)}">{mwr != null ? pct(mwr, 2) : '–'}</b><em>{t('money-weighted')}</em></div>
          {#if !o.hide}
            <div><span>{t('Guadagno netto stimato')}</span><b class="num {tone(r.net)}">{money(D(r.net), cur, 0, true)}</b><em>{t('dopo imposte al {x}', { x: pct(r.taxRate, 0, false) })}</em></div>
            <div><span>{t('Liquidità')}</span><b class="num">{money(D(r.cash), cur, 0)}</b></div>
          {/if}
        </div>
        {#if o.period !== 'all'}
          <p class="psum">{o.hide
            ? t('Nel periodo ({p}) il portafoglio ha reso {g} rispetto al valore iniziale.', { p: perLabel, g: pct(ps.startValue ? (ps.gain / ps.startValue) * 100 : 0) })
            : t('Nel periodo ({p}): versati {v}, guadagno di mercato {g}, dividendi {d}, costi {c}.', { p: perLabel, v: money(D(ps.flows), cur, 0), g: money(D(ps.gain), cur, 0, true), d: money(D(ps.dividends), cur, 0), c: money(D(ps.fees + ps.tradeFees + ps.taxes), cur, 0) })}</p>
        {/if}
      </section>
    {/if}

    {#if has('chart') && pts.length > 1}
      <section class="pb">
        <h2>{o.hide ? t('Guadagno percentuale nel tempo') : t('Valore e versato nel tempo')}</h2>
        {#if o.hide}
          <LineChart lines={[{ name: t('Guadagno sul versato'), color: C.a, pts: pctPts, area: true }]} xTicks={pctTicks.map((x) => x.x)} xLabel={(x) => pctTicks.find((k) => Math.abs(k.x - x) < 1e-6)?.l ?? ''} yLabel={(v) => `${num(v, 0)}%`} ariaLabel={t('Guadagno percentuale nel tempo')} />
        {:else}
          <PortfolioChart points={pts} mode="value" currency={cur} height={250} />
        {/if}
      </section>
    {/if}

    {#if has('composition') && r.positions.length}
      <section class="pb comp"><Composition result={r} /></section>
    {/if}

    {#if has('positions') && r.positions.length}
      <section>
        <h2>{t('Posizioni')}</h2>
        <table class="rt">
          <thead><tr><th>{t('Strumento')}</th>{#if !o.hide}<th class="n">{t('Quantità')}</th><th class="n">{t('Prezzo medio')}</th><th class="n">{t('Prezzo')}</th><th class="n">{t('Valore')}</th>{/if}<th class="n">{t('Guadagno')}</th><th class="n">{t('Peso')}</th></tr></thead>
          <tbody>{#each r.positions as p}
            <tr><td><b>{p.name}</b><span class="sub">{p.symbol || ''}{p.inst?.isin ? ` · ${p.inst.isin}` : ''}</span></td>
              {#if !o.hide}<td class="n num">{qty(p.qty)}</td><td class="n num">{money(D(p.avg), cur)}</td><td class="n num">{money(D(p.price), cur)}</td><td class="n num">{money(D(p.value), cur, 0)}</td>{/if}
              <td class="n num {tone(p.gain)}">{#if o.hide}{pct(p.gainPct)}{:else}{money(D(p.gain), cur, 0, true)}<span class="sub">{pct(p.gainPct)}</span>{/if}</td>
              <td class="n num">{num(p.weight, 1)}%</td></tr>
          {/each}</tbody>
        </table>
      </section>
    {/if}

    {#if has('fire') && pa}
      {@const mid = pa.scen[1]}
      <section class="pb">
        <h2>{t('Verso la libertà finanziaria')}</h2>
        <div class="fire">
          <div class="fbar" role="progressbar" aria-valuenow={Math.round(pa.progress)} aria-valuemin="0" aria-valuemax="100"><i style="width:{pa.progress}%"></i></div>
          <p><b class="num">{num(pa.progress, 1)}%</b> {o.hide ? t('del capitale necessario a {n} anni', { n: plan.p.targetAge }) : t('del capitale necessario a {n} anni ({x})', { n: plan.p.targetAge, x: money(D(pa.need), cur, 0) })}.
            {mid.fireAge != null ? t('Nello scenario medio ({r}% annuo) la libertà finanziaria arriva a {n} anni.', { r: num(plan.p.returns[1], 1), n: mid.fireAge }) : t('Nello scenario medio non viene raggiunta entro {n} anni.', { n: plan.p.horizon })}</p>
        </div>
        <LineChart height={250} ariaLabel={t('Proiezione del capitale')}
          band={{ lo: clip(pa.scen[0].rows).map((x) => [x.age, x.capital]), hi: clip(pa.scen[2].rows).map((x) => [x.age, x.capital]), color: C.a }}
          lines={[{ name: t('Scenario medio ({r}%)', { r: num(plan.p.returns[1], 1) }), color: C.a, pts: clip(mid.rows).map((x) => [x.age, x.capital]), width: 2.5 },
            { name: t('Capitale necessario'), color: C.need, pts: clip(mid.rows).map((x) => [x.age, x.needed]), dash: true }]}
          yLabel={(v) => (o.hide ? '' : compact(v))} marker={{ x: plan.p.targetAge, label: t('{n} anni', { n: plan.p.targetAge }) }} />
        <p class="note">{t('Fascia: scenari dal {a}% al {b}% annuo. Spesa {s} al mese in euro di oggi, prelievo del {w}%, inflazione {i}%.', { a: num(plan.p.returns[0], 1), b: num(plan.p.returns[2], 1), s: o.hide ? '•••' : money(plan.p.spend, 'EUR', 0), w: num(plan.p.withdrawal, 1), i: num(plan.p.inflation, 1) })}
          {#if defaults('age', 'targetAge', 'spend')} <span class="dflt">{t('Parametri predefiniti: impostali in Pianifica per una proiezione personale.')}</span>{/if}</p>
      </section>
    {/if}

    {#if has('pac') && pa}
      {@const end = pa.pac[pa.pac.length - 1]}
      <section class="pb">
        <h2>{t('Piano di accumulo')}</h2>
        <p class="lead">{o.hide
          ? t('In {n} anni al {r}% annuo il capitale cresce del {g} rispetto al versato.', { n: plan.p.pacYears, r: num(plan.p.pacRate, 1), g: pct(end.contributed ? (end.gain / end.contributed) * 100 : 0) })
          : t('Versando {m} al mese per {n} anni al {r}% annuo: {c} di capitale, {v} versati, {x} netti dopo le imposte ({y} in euro di oggi).', { m: money(pa.input.monthly, 'EUR', 0), n: plan.p.pacYears, r: num(plan.p.pacRate, 1), c: money(end.capital, 'EUR', 0), v: money(end.contributed, 'EUR', 0), x: money(end.net, 'EUR', 0), y: money(end.real, 'EUR', 0) })}</p>
        <LineChart height={220} ariaLabel={t('Proiezione del PAC')} xLabel={(x) => t('anno {n}', { n: x })} yLabel={(v) => (o.hide ? '' : compact(v))}
          lines={[{ name: t('Capitale'), color: C.a, pts: pa.pac.map((x) => [x.year, x.capital]), area: true, width: 2.5 },
            { name: t('Versato'), color: C.inv, pts: pa.pac.map((x) => [x.year, x.contributed]) },
            { name: t('Netto in euro di oggi'), color: C.c2, pts: pa.pac.map((x) => [x.year, x.real]), dash: true }]} />
        {#if defaults('pacYears', 'pacRate')}<p class="note dflt">{t('Durata e rendimento predefiniti; versamento e capitale iniziale presi dal portafoglio.')}</p>{/if}
      </section>
    {/if}

    {#if has('goal') && pa && !o.hide}
      <section class="pb">
        <h2>{t('Obiettivo')}</h2>
        <p class="lead">{o.hide ? t('Versamento mensile necessario per l’obiettivo in {n} anni:', { n: plan.p.goalYears }) : t('Per arrivare a {x} in {n} anni partendo da {s} serve versare ogni mese:', { x: money(plan.p.goal, 'EUR', 0), n: plan.p.goalYears, s: money(pa.input.start, 'EUR', 0) })}</p>
        <div class="goal">
          {#each pa.goal as g, i}
            <div><span>{[t('Pessimistico'), t('Medio'), t('Ottimistico')][i]} · {num(plan.p.returns[i], 1)}%</span><b class="num">{money(g, 'EUR', 0)}</b>
              <i class="gb"><i style="width:{Math.min(100, (g / Math.max(...pa.goal, 1)) * 100)}%"></i></i></div>
          {/each}
        </div>
        {#if defaults('goal', 'goalYears')}<p class="note dflt">{t('Obiettivo predefinito: impostalo in Pianifica.')}</p>{/if}
      </section>
    {/if}

    {#if has('returns')}
      <section class="pb ret"><Returns result={r} /></section>
    {/if}

    {#if has('tax')}
      <section class="pb">
        <h2>{t('Fiscalità')}</h2>
        <div class="kpis three">
          <div><span>{t('Plusvalenze realizzate')} · {perLabel}</span><b class="num {tone(realizedIn.reduce((s, e) => s + e.pl, 0))}">{money(D(realizedIn.reduce((s, e) => s + e.pl, 0)), cur, 0, true)}</b><em>{t('{n} vendite', { n: realizedIn.length })}</em></div>
          <div><span>{t('Minusvalenze compensabili')}</span><b class="num">{money(D(bag.available), cur, 0)}</b><em>{bag.expired > 0.5 ? t('{x} già scadute', { x: money(D(bag.expired), cur, 0) }) : ' '}</em></div>
          <div><span>{t('Imposta stimata se vendessi oggi')}</span><b class="num">{money(D(r.taxEstimate), cur, 0)}</b><em>{t('aliquota {x}', { x: pct(r.taxRate, 0, false) })}</em></div>
        </div>
        {#if bag.credits.length}
          <table class="rt slim">
            <thead><tr><th>{t('Anno della minusvalenza')}</th><th class="n">{t('Importo')}</th><th class="n">{t('Residuo')}</th><th class="n">{t('Scade il')}</th></tr></thead>
            <tbody>{#each bag.credits as c}<tr><td>{c.year}</td><td class="n num">{money(D(c.amount), cur)}</td><td class="n num">{money(D(c.left), cur)}</td><td class="n num">31/12/{c.expires}</td></tr>{/each}</tbody>
          </table>
        {/if}
        <p class="note">{t('Stima con il prezzo medio ponderato. Le plusvalenze sugli ETF sono redditi di capitale e non compensano le minusvalenze. Il saldo ufficiale è nel rendiconto della banca.')}</p>
      </section>
    {/if}

    {#if has('costs')}
      <section class="pb">
        <h2>{t('Costi e dividendi')}</h2>
        <div class="kpis three">
          <div><span>{t('Costo annuo dei fondi (TER)')}</span><b class="num">{money(D(yearly.ter), cur, 0)}</b><em>{yearly.missing ? t('TER mancante per alcuni titoli') : ' '}</em></div>
          <div><span>{t('Imposta di bollo annua')}</span><b class="num">{money(D(yearly.stamp), cur, 0)}</b><em>0,20%</em></div>
          <div><span>{t('Costo totale annuo')}</span><b class="num">{money(D(yearly.total), cur, 0)}</b><em>{pct(yearly.pct, 2, false)} {t('del portafoglio')}</em></div>
        </div>
        {#if cby.length}
          <table class="rt slim">
            <thead><tr><th>{t('Anno')}</th><th class="n">{t('Commissioni operazioni')}</th><th class="n">{t('Canoni e spese')}</th><th class="n">{t('Imposte')}</th><th class="n">{t('Dividendi')}</th><th class="n">{t('Interessi')}</th></tr></thead>
            <tbody>{#each cby as c}<tr><td>{c.year}</td><td class="n num">{money(D(c.tradeFees), cur)}</td><td class="n num">{money(D(c.fees), cur)}</td><td class="n num">{money(D(c.taxes), cur)}</td><td class="n num up">{money(D(c.dividends), cur)}</td><td class="n num">{money(D(c.interest), cur)}</td></tr>{/each}</tbody>
          </table>
        {/if}
      </section>
    {/if}

    {#if has('movements') && moves.length}
      <section>
        <h2>{t('Movimenti')} · {perLabel}</h2>
        <table class="rt slim mv">
          <thead><tr><th>{t('Data')}</th><th>{t('Tipo')}</th><th>{t('Descrizione')}</th><th class="n">{t('Quantità')}</th>{#if !o.hide}<th class="n">{t('Importo')}</th>{/if}</tr></thead>
          <tbody>{#each moves as m}<tr><td class="num">{dateIt(m.date)}</td><td>{t(KIND_LABEL[m.kind])}</td><td class="clip">{m.alias || m.description}</td><td class="n num">{m.quantity ? qty(m.quantity) : ''}</td>{#if !o.hide}<td class="n num {tone(m.amount)}">{money(m.amount, m.currency, 2, true)}</td>{/if}</tr>{/each}</tbody>
        </table>
      </section>
    {/if}

    <footer class="foot">{t('Prezzi aggiornati al {d}. Prezzo medio di carico calcolato sui movimenti importati. Le imposte sono stime e non sostituiscono il calcolo dell’intermediario. Le proiezioni non sono previsioni.', { d: dateIt(today()) })}</footer>
  </article>
{/if}

<style>
  .page { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; margin-bottom: 16px; flex-wrap: wrap; }
  .page p { margin-top: 4px; font-size: 13.5px; }
  .pad { padding: 28px; }
  .filters { display: grid; gap: 16px; padding: 18px 20px; margin-bottom: 20px; max-width: 900px; margin-inline: auto; }
  .fs { display: grid; gap: 8px; }
  .chips { display: flex; gap: 6px; flex-wrap: wrap; }
  .chip { display: inline-flex; gap: 5px; align-items: center; height: 30px; padding: 0 12px; border-radius: 15px; border: 1px solid var(--line-2); background: var(--surface); color: var(--text-2); font-size: 13px; font-weight: 560; cursor: pointer; }
  .chip[aria-pressed='true'] { background: var(--accent-soft); border-color: color-mix(in oklab, var(--accent) 45%, var(--line-2)); color: var(--accent-2); }
  .fr { display: flex; gap: 18px; align-items: flex-end; flex-wrap: wrap; }
  .f { display: grid; gap: 6px; } .f select { min-height: 34px; min-width: 180px; }
  .tg { display: flex; gap: 10px; align-items: flex-start; margin-left: auto; cursor: pointer; }
  .tg input { margin-top: 3px; }
  .tg > span { display: grid; gap: 2px; font-size: 13px; }

  .paper { background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-lg); padding: 40px 44px; display: grid; gap: 34px; max-width: 900px; margin: 0 auto; }
  .paper > * { min-width: 0; }
  .paper h2 { margin: 0 0 12px; font-size: 17px; letter-spacing: -0.01em; }
  .cover { display: grid; gap: 22px; padding-bottom: 22px; border-bottom: 1px solid var(--line); }
  .brand { display: inline-flex; gap: 9px; align-items: center; font-weight: 700; font-size: 16px; }
  .cover h1 { font-size: 30px; letter-spacing: -0.025em; margin: 0; }
  .cover p { margin: 6px 0 0; color: var(--text-2); font-size: 14px; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 1px; background: var(--line); border: 1px solid var(--line); border-radius: var(--r-lg); overflow: hidden; }
  .kpis > div { display: grid; gap: 4px; padding: 16px 18px; background: var(--surface); min-width: 0; align-content: start; }
  .kpis span { font-size: 12.5px; color: var(--text-2); }
  .kpis b { font-size: 24px; font-weight: 680; letter-spacing: -0.02em; }
  .kpis em { font-style: normal; font-size: 12px; color: var(--text-3); min-height: 15px; }
  .psum, .lead { margin: 12px 0 0; font-size: 13.5px; color: var(--text-2); line-height: 1.55; }
  .lead { margin: 0 0 12px; }
  .rt { width: 100%; border-collapse: collapse; font-size: 13px; }
  .rt th { text-align: left; font-size: 11.5px; font-weight: 600; color: var(--text-3); padding: 8px 8px; border-bottom: 1px solid var(--line-2); }
  .rt td { padding: 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
  .rt .n { text-align: right; }
  .rt th:first-child, .rt td:first-child { padding-left: 0; } .rt th:last-child, .rt td:last-child { padding-right: 0; }
  .rt .sub { display: block; font-size: 11.5px; color: var(--text-3); }
  .rt.slim td { padding-block: 6px; }
  .rt + .note, .kpis + .rt { margin-top: 14px; }
  .clip { max-width: 340px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fire { display: grid; gap: 8px; margin-bottom: 14px; }
  .fire p { margin: 0; font-size: 13.5px; color: var(--text-2); } .fire b { color: var(--text); font-size: 16px; }
  .fbar { height: 10px; border-radius: 99px; background: var(--surface-3); overflow: hidden; }
  .fbar i { display: block; height: 100%; background: var(--accent); border-radius: 99px; }
  .goal { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
  .goal > div { display: grid; gap: 6px; padding: 14px 16px; border: 1px solid var(--line); border-radius: var(--r); }
  .goal span { font-size: 12.5px; color: var(--text-2); } .goal b { font-size: 20px; font-weight: 680; }
  .gb { display: block; height: 6px; border-radius: 99px; background: var(--surface-3); overflow: hidden; }
  .gb i { display: block; height: 100%; background: var(--accent); }
  .note { font-size: 12px; color: var(--text-3); margin: 10px 0 0; line-height: 1.5; }
  .dflt { color: color-mix(in oklab, var(--warn) 70%, var(--text-2)); }
  .foot { font-size: 11.5px; color: var(--text-3); border-top: 1px solid var(--line); padding-top: 14px; line-height: 1.5; }
  .comp :global(.seg), .ret :global(.card-h .hint) { display: none; }
  .comp :global(.legend) { max-height: none !important; overflow: visible !important; }
  .ret :global(.card-h) { padding: 0 0 4px; }
  .pb { break-inside: avoid; }
  @media screen and (max-width: 760px) {
    .paper { padding: 20px 14px; gap: 26px; }
    .goal { grid-template-columns: 1fr; }
    .kpis { grid-template-columns: 1fr 1fr; }
    .tg { margin-left: 0; }
  }
  @media print {
    @page { size: A4; margin: 16mm 14mm 18mm; @bottom-right { content: counter(page) ' / ' counter(pages); font-size: 9pt; color: #777; } @bottom-left { content: 'Marea'; font-size: 9pt; color: #777; } }
    .paper { border: 0; padding: 0; max-width: none; gap: 26px; }
    .cover { break-after: avoid; }
    .rt thead { display: table-header-group; }
    .rt tr { break-inside: avoid; }
    h2 { break-after: avoid; }
  }
</style>
