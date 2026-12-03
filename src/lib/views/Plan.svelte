<script lang="ts">
  import { mtable } from '../ui/mtable';
  import { app } from '../stores/app.svelte';
  import { t, tk } from '../i18n/index.svelte';
  import { simulateFire, simulatePac, requiredMonthly, xirr, type FireInput } from '../core/plan';
  import { compact, money, num, pct } from '../core/format';
  import { niceTicks, monotonePath } from '../core/smooth';
  import { today, toMs } from '../core/engine';
  import Icon from '../ui/Icon.svelte';

  const r = $derived(app.result);
  const cur = $derived(app.displayCurrency);
  type Tab = 'fire' | 'pac' | 'goal' | 'saved';
  let tab = $state<Tab>((app.settings.plan_tab as Tab) || 'fire');
  const TABS: [Tab, string][] = [['fire', tk('Piano FIRE')], ['pac', tk('PAC')], ['goal', tk('Obiettivo')], ['saved', tk('Salvate')]];

  // dati reali dal portafoglio
  const nowValue = $derived(Math.round(r.value));
  const nowCost = $derived(Math.round(r.invested));
  const avgMonthly = $derived.by(() => {
    const s = r.series; if (s.length < 2) return 0;
    const end = s[s.length - 1], from = toMs(today()) - 365 * 864e5;
    const start = s.find((p) => p.t >= from) || s[0];
    const months = Math.max(1, (end.t - start.t) / (30.44 * 864e5));
    return Math.max(0, Math.round((end.invested - start.invested) / months / 10) * 10);
  });
  const realReturn = $derived.by(() => {
    const flows = r.deposits.map((d) => ({ d: d.d, v: -d.amount }));
    if (!flows.length || r.value <= 0) return null;
    flows.push({ d: today(), v: r.value });
    const x = xirr(flows);
    return x != null && Number.isFinite(x) && Math.abs(x) < 80 ? x : null;
  });

  // parametri, salvati nelle impostazioni
  interface Params { age: number; start: number | null; monthly: number | null; growth: number; spend: number; targetAge: number; horizon: number;
    income: { from: number; monthly: number }[]; oneOff: { age: number; amount: number }[]; returns: [number, number, number]; inflation: number; withdrawal: number;
    pacYears: number; pacRate: number; goal: number; goalYears: number }
  const DEF: Params = { age: 35, start: null, monthly: null, growth: 0, spend: 2000, targetAge: 55, horizon: 95, income: [{ from: 67, monthly: 900 }], oneOff: [],
    returns: [5, 7, 9], inflation: 2, withdrawal: 4, pacYears: 20, pacRate: 7, goal: 100000, goalYears: 10 };
  function load(): Params { try { return { ...DEF, ...JSON.parse(app.settings.plan || '{}') }; } catch { return { ...DEF }; } }
  let p = $state<Params>(load());
  let saveTimer = 0;
  $effect(() => { const s = JSON.stringify(p); clearTimeout(saveTimer); saveTimer = window.setTimeout(() => app.saveSetting('plan', s), 500); });
  const start = $derived(p.start ?? nowValue);
  const monthly = $derived(p.monthly ?? avgMonthly);

  const input = $derived<FireInput>({ age: p.age, start, startCost: p.start == null ? nowCost : start, monthly, monthlyGrowth: p.growth, spend: p.spend, targetAge: p.targetAge,
    income: p.income, oneOff: p.oneOff, returns: p.returns, inflation: p.inflation, tax: app.taxRate, withdrawal: p.withdrawal, horizon: p.horizon });
  const scen = $derived(p.returns.map((x) => simulateFire(input, x)));
  const mid = $derived(scen[1]);
  const atTarget = $derived(mid.rows.find((x) => x.age === p.targetAge));

  // grafico FIRE
  let width = $state(760);
  let hover = $state<number | null>(null);
  let chartH = $state(300);
  const H = $derived(Math.max(220, Math.min(720, chartH - 12)));
  const ML = 8, MR = 62, MT = 16, MB = 28;
  const chart = $derived.by(() => {
    const W = Math.max(360, width), iw = W - ML - MR, ih = H - MT - MB;
    const now = toMs(today());
    const past = r.series.filter((x) => x.value > 0).map((x) => ({ age: p.age - (now - x.t) / (365.25 * 864e5), v: x.value }));
    const a0 = Math.min(p.age, past[0]?.age ?? p.age), a1 = p.horizon;
    const X = (a: number) => ML + ((a - a0) / (a1 - a0 || 1)) * iw;
    const hi0 = Math.max(...scen[2].rows.filter((x) => x.age <= Math.min(a1, (mid.fireAge ?? p.targetAge) + 15)).map((x) => x.capital), ...mid.rows.map((x) => x.needed), ...past.map((x) => x.v), 1);
    const ticks = niceTicks(0, hi0 * 1.05, 5), hi = ticks[ticks.length - 1];
    const Y = (v: number) => MT + (1 - Math.min(v, hi * 1.1) / hi) * ih;
    const line = (rows: { age: number; capital: number }[]) => monotonePath(rows.map((x) => [X(x.age), Y(x.capital)]));
    const band = scen[2].rows.map((x) => `${X(x.age)},${Y(x.capital)}`).join(' ') + ' ' + [...scen[0].rows].reverse().map((x) => `${X(x.age)},${Y(x.capital)}`).join(' ');
    const step = a1 - a0 > 40 ? 10 : 5;
    const xt: number[] = []; for (let a = Math.ceil(a0 / step) * step; a <= a1; a += step) xt.push(a);
    return { W, iw, ih, X, Y, ticks, xt, band, mid: line(mid.rows), need: monotonePath(mid.rows.map((x) => [X(x.age), Y(x.needed)])),
      past: past.length > 1 ? monotonePath(past.map((x) => [X(x.age), Y(x.v)])) : '', a0, a1 };
  });
  function move(e: PointerEvent) {
    const rc = (e.currentTarget as SVGElement).getBoundingClientRect();
    const x = ((e.clientX - rc.left) * chart.W) / rc.width;
    const age = Math.round(chart.a0 + ((x - ML) / chart.iw) * (chart.a1 - chart.a0));
    hover = age >= p.age && age <= p.horizon ? age : null;
  }

  // PAC e obiettivo
  const pac = $derived(simulatePac({ start, monthly, years: p.pacYears, rate: p.pacRate, growth: p.growth, tax: app.taxRate, inflation: p.inflation }));
  const pacEnd = $derived(pac[pac.length - 1]);
  const need = $derived(p.returns.map((x) => requiredMonthly(p.goal, start, p.goalYears, x)));

  // scenari salvati
  interface Saved { name: string; at: string; p: Params }
  let saved = $state<Saved[]>((() => { try { return JSON.parse(app.settings.plan_saved || '[]'); } catch { return []; } })());
  let saveName = $state('');
  function persistSaved() { app.saveSetting('plan_saved', JSON.stringify(saved)); }
  function saveNow() { saved = [{ name: saveName.trim() || t('Scenario del {d}', { d: new Date().toLocaleDateString() }), at: today(), p: JSON.parse(JSON.stringify(p)) }, ...saved]; saveName = ''; persistSaved(); app.toast(t('Scenario salvato.')); }
  function setTab(x: Tab) { tab = x; app.saveSetting('plan_tab', x); }
  const yrs = (n: number) => (n === 1 ? t('1 anno') : t('{n} anni', { n }));
</script>

<header class="page">
  <div><h1>{t('Pianifica')}</h1><p class="muted">{t('Simulazioni partite dal tuo portafoglio reale: valore attuale, versamenti medi e aliquota sono già compilati.')}</p></div>
  <div class="seg" role="group" aria-label={t('Simulatore')}>
    {#each TABS as [id, label]}<button aria-pressed={tab === id} onclick={() => setTab(id)}>{t(label)}{id === 'saved' && saved.length ? ` (${saved.length})` : ''}</button>{/each}
  </div>
</header>

{#snippet numField(label: string, value: number, set: (v: number) => void, opt: { suffix?: string; step?: number; hint?: string; min?: number; max?: number } = {})}
  <label class="f"><span class="label">{label}</span>
    <span class="in"><input type="number" step={opt.step ?? 1} min={opt.min} max={opt.max} value={value} oninput={(e) => { const v = parseFloat((e.currentTarget as HTMLInputElement).value); if (Number.isFinite(v)) set(v); }} />{#if opt.suffix}<i>{opt.suffix}</i>{/if}</span>
    {#if opt.hint}<span class="faint hint2">{opt.hint}</span>{/if}
  </label>
{/snippet}

{#snippet fromMarea(isAuto: boolean, reset: () => void)}
  {#if isAuto}<span class="auto"><Icon name="link" size={12} />{t('dal portafoglio')}</span>{:else}<button class="lnk" onclick={reset}>{t('usa il valore del portafoglio')}</button>{/if}
{/snippet}

{#if tab === 'fire'}
  <div class="layout fit">
    <aside class="card inputs">
      <h3>{t('I tuoi dati')}</h3>
      <div class="g2">
        {@render numField(t('Età attuale'), p.age, (v) => (p.age = v), { min: 14, max: 90 })}
        {@render numField(t('Età a cui vorresti smettere'), p.targetAge, (v) => (p.targetAge = v), { min: p.age + 1, max: 90 })}
        <div class="f2">{@render numField(t('Già investito'), start, (v) => (p.start = v), { suffix: '€', step: 1000 })}{@render fromMarea(p.start == null, () => (p.start = null))}</div>
        <div class="f2">{@render numField(t('Investimento mensile'), monthly, (v) => (p.monthly = v), { suffix: '€', step: 50 })}{@render fromMarea(p.monthly == null, () => (p.monthly = null))}</div>
        {@render numField(t('Spesa mensile desiderata'), p.spend, (v) => (p.spend = v), { suffix: '€', step: 100, hint: t('In euro di oggi') })}
        {@render numField(t('Aumento annuo del versamento'), p.growth, (v) => (p.growth = v), { suffix: '%', step: 0.5 })}
      </div>

      <h3>{t('Pensione e altre entrate')}</h3>
      {#each p.income as inc, i}
        <div class="pair">{@render numField(t('Da età'), inc.from, (v) => (inc.from = v))}{@render numField(t('Netto al mese'), inc.monthly, (v) => (inc.monthly = v), { suffix: '€', step: 50 })}
          <button class="icon-btn" aria-label={t('Rimuovi')} onclick={() => p.income.splice(i, 1)}><Icon name="x" size={14} /></button></div>
      {/each}
      {#each p.oneOff as o, i}
        <div class="pair">{@render numField(t('A età'), o.age, (v) => (o.age = v))}{@render numField(t('Una tantum'), o.amount, (v) => (o.amount = v), { suffix: '€', step: 1000 })}
          <button class="icon-btn" aria-label={t('Rimuovi')} onclick={() => p.oneOff.splice(i, 1)}><Icon name="x" size={14} /></button></div>
      {/each}
      <div class="row"><button class="btn sm" onclick={() => p.income.push({ from: 67, monthly: 500 })}>{t('+ Entrata mensile')}</button><button class="btn sm" onclick={() => p.oneOff.push({ age: p.age + 10, amount: 10000 })}>{t('+ Una tantum')}</button></div>

      <h3>{t('Ipotesi')}</h3>
      <div class="tri">
        {@render numField(t('Pessimistico'), p.returns[0], (v) => (p.returns[0] = v), { suffix: '%', step: 0.5 })}
        {@render numField(t('Medio'), p.returns[1], (v) => (p.returns[1] = v), { suffix: '%', step: 0.5 })}
        {@render numField(t('Ottimistico'), p.returns[2], (v) => (p.returns[2] = v), { suffix: '%', step: 0.5 })}
      </div>
      {#if realReturn != null}<p class="faint hint2">{t('Il tuo rendimento annuo finora (money-weighted): {x}', { x: pct(realReturn, 1) })}</p>{/if}
      <div class="tri">
        {@render numField(t('Inflazione'), p.inflation, (v) => (p.inflation = v), { suffix: '%', step: 0.1 })}
        {@render numField(t('Prelievo annuo'), p.withdrawal, (v) => (p.withdrawal = v), { suffix: '%', step: 0.25 })}
        <div class="f"><span class="label">{t('Tasse')}</span><span class="in ro"><b class="num">{num(app.taxRate, 0)}</b><i>%</i></span><span class="faint hint2">{t('Dalle impostazioni')}</span></div>
      </div>
    </aside>

    <div class="out">
      <section class="card result compact">
        <div class="hero2">
        {#if mid.fireAge != null}
          <div class="big"><span class="label">{t('Libertà finanziaria a')}</span><b class="num">{t('{n} anni', { n: mid.fireAge })}</b>
            <span class="muted">{t('fra {y}, con rendimento medio del {r}%', { y: yrs(mid.fireAge - p.age), r: num(p.returns[1], 1) })}</span></div>
        {:else}
          <div class="big"><span class="label">{t('Libertà finanziaria')}</span><b class="down">{t('Non raggiunta entro i {n} anni', { n: p.horizon })}</b>
            <span class="muted">{t('Aumenta il versamento mensile o riduci la spesa desiderata.')}</span></div>
        {/if}
        <div class="kpis">
          <div><span class="label">{t('Capitale necessario a {n} anni', { n: p.targetAge })}</span><b class="num">{money(app.disp(atTarget?.needed ?? 0), cur, 0)}</b></div>
          <div><span class="label">{t('Capitale che avrai a {n} anni', { n: p.targetAge })}</span><b class="num {atTarget && atTarget.capital >= atTarget.needed ? 'up' : 'down'}">{money(app.disp(atTarget?.capital ?? 0), cur, 0)}</b></div>
          <div><span class="label">{t('Versamenti totali fino ad allora')}</span><b class="num">{money(app.disp(atTarget?.contributed ?? 0), cur, 0)}</b></div>
        </div>
        </div>
        <div class="scen">
          {#each scen as s, i}
            <div class:on={i === 1}><span class="label">{[t('Pessimistico'), t('Medio'), t('Ottimistico')][i]} · {num(s.rate, 1)}%</span>
              <b class="num">{s.fireAge != null ? t('{n} anni', { n: s.fireAge }) : '—'}</b>
              <span class="faint">{s.capitalAtFire != null ? money(app.disp(s.capitalAtFire), cur, 0) : t('non raggiunta')}</span></div>
          {/each}
        </div>
      </section>

      <section class="card chartcard">
        <div class="card-h"><h2>{t('Il capitale negli anni')} <span class="info" title={t('Il capitale necessario copre la spesa non coperta dalle altre entrate, rivalutata per l’inflazione, al tasso di prelievo scelto e al lordo delle tasse sulla parte di guadagno. Rendimenti costanti: i mercati reali oscillano.')}><Icon name="info" size={14} /></span></h2>
          <div class="save"><input type="text" placeholder={t('Nome dello scenario')} bind:value={saveName} /><button class="btn sm" onclick={saveNow}><Icon name="download" size={14} />{t('Salva scenario')}</button></div></div>
        <div class="lg pad"><span><i class="c-past"></i>{t('Il tuo portafoglio finora')}</span><span><i class="c-mid"></i>{t('Scenario medio')}</span><span><i class="c-band"></i>{t('Fra pessimistico e ottimistico')}</span><span><i class="c-need"></i>{t('Capitale necessario')}</span></div>
        <div class="chart" bind:clientHeight={chartH}><div class="cw" bind:clientWidth={width}>
          <svg width="100%" height={H} viewBox="0 0 {chart.W} {H}" role="img" aria-label={t('Il capitale negli anni')} onpointermove={move} onpointerleave={() => (hover = null)}>
            {#if mid.fireAge != null}
              <rect x={chart.X(p.age)} y={MT} width={chart.X(mid.fireAge) - chart.X(p.age)} height={chart.ih} class="z-acc" />
              <rect x={chart.X(mid.fireAge)} y={MT} width={chart.X(p.horizon) - chart.X(mid.fireAge)} height={chart.ih} class="z-fire" />
              <text x={(chart.X(p.age) + chart.X(mid.fireAge)) / 2} y={MT + 16} text-anchor="middle" class="zl">{t('Accumulo')}</text>
              <text x={(chart.X(mid.fireAge) + chart.X(p.horizon)) / 2} y={MT + 16} text-anchor="middle" class="zl">FIRE</text>
            {/if}
            {#each chart.ticks as v}<line x1={ML} x2={chart.W - MR} y1={chart.Y(v)} y2={chart.Y(v)} class="grid" /><text x={chart.W - MR + 8} y={chart.Y(v) + 4} class="ax">{compact(v)}</text>{/each}
            {#each chart.xt as a}<text x={chart.X(a)} y={H - 8} text-anchor="middle" class="ax">{a}</text>{/each}
            <defs><clipPath id="plotclip"><rect x={ML} y={MT} width={chart.iw} height={chart.ih} /></clipPath></defs>
            <g clip-path="url(#plotclip)">
              <polygon points={chart.band} class="band" />
              <path d={chart.need} class="need" />
              {#if chart.past}<path d={chart.past} class="past" />{/if}
              <path d={chart.mid} class="mid" />
            </g>
            <line x1={chart.X(p.age)} x2={chart.X(p.age)} y1={MT} y2={H - MB} class="now" />
            {#if mid.fireAge != null}<circle cx={chart.X(mid.fireAge)} cy={chart.Y(mid.capitalAtFire ?? 0)} r="5" class="dot" />{/if}
            {#if hover != null}
              {@const row = mid.rows.find((x) => x.age === hover)}
              {#if row}<line x1={chart.X(hover)} x2={chart.X(hover)} y1={MT} y2={H - MB} class="cross" /><circle cx={chart.X(hover)} cy={chart.Y(row.capital)} r="4" class="dot" />{/if}
            {/if}
          </svg>
          {#if hover != null}
            {@const i = mid.rows.findIndex((x) => x.age === hover)}
            {#if i >= 0}
              <div class="tip" style="left:{Math.max(110, Math.min(width - 110, chart.X(hover) * (width / chart.W)))}px">
                <b>{t('A {n} anni', { n: hover })}</b>
                <div><span>{t('Pessimistico')}</span><span class="num">{money(app.disp(scen[0].rows[i].capital), cur, 0)}</span></div>
                <div><span>{t('Medio')}</span><span class="num">{money(app.disp(scen[1].rows[i].capital), cur, 0)}</span></div>
                <div><span>{t('Ottimistico')}</span><span class="num">{money(app.disp(scen[2].rows[i].capital), cur, 0)}</span></div>
                <div><span>{t('Capitale necessario')}</span><span class="num">{money(app.disp(mid.rows[i].needed), cur, 0)}</span></div>
              </div>
            {/if}
          {/if}
        </div></div>
      </section>
    </div>
  </div>

{:else if tab === 'pac'}
  <div class="layout">
    <aside class="card inputs">
      <h3>{t('Piano di accumulo')}</h3>
      <div class="f2">{@render numField(t('Capitale iniziale'), start, (v) => (p.start = v), { suffix: '€', step: 1000 })}{@render fromMarea(p.start == null, () => (p.start = null))}</div>
      <div class="f2">{@render numField(t('Versamento mensile'), monthly, (v) => (p.monthly = v), { suffix: '€', step: 50 })}{@render fromMarea(p.monthly == null, () => (p.monthly = null))}</div>
      {@render numField(t('Durata'), p.pacYears, (v) => (p.pacYears = v), { suffix: t('anni'), min: 1, max: 60 })}
      {@render numField(t('Rendimento annuo atteso'), p.pacRate, (v) => (p.pacRate = v), { suffix: '%', step: 0.5 })}
      {@render numField(t('Aumento annuo del versamento'), p.growth, (v) => (p.growth = v), { suffix: '%', step: 0.5 })}
      {@render numField(t('Inflazione'), p.inflation, (v) => (p.inflation = v), { suffix: '%', step: 0.1 })}
    </aside>
    <div class="out">
      <section class="card result">
        <div class="big"><span class="label">{t('Fra {y}', { y: yrs(p.pacYears) })}</span><b class="num">{money(app.disp(pacEnd.capital), cur, 0)}</b>
          <span class="muted">{t('{x} al netto delle tasse, {y} in euro di oggi', { x: money(app.disp(pacEnd.net), cur, 0), y: money(app.disp(pacEnd.real), cur, 0) })}</span></div>
        <div class="kpis">
          <div><span class="label">{t('Versato')}</span><b class="num">{money(app.disp(pacEnd.contributed), cur, 0)}</b></div>
          <div><span class="label">{t('Guadagno lordo')}</span><b class="num up">{money(app.disp(pacEnd.gain), cur, 0, true)}</b></div>
          <div><span class="label">{t('Tasse stimate ({x}%)', { x: num(app.taxRate, 0) })}</span><b class="num">{money(app.disp(pacEnd.capital - pacEnd.net), cur, 0)}</b></div>
        </div>
      </section>
      <section class="card">
        <div class="card-h"><h2>{t('Anno per anno')}</h2></div>
        <div class="bars">
          {#each pac.slice(1) as row}
            {@const max = pacEnd.capital || 1}
            <div class="bar" title="{t('Anno {n}', { n: row.year })}: {money(app.disp(row.capital), cur, 0)}">
              <i class="c" style="height:{(row.contributed / max) * 100}%"></i><i class="g" style="height:{(Math.max(0, row.gain) / max) * 100}%"></i>
            </div>
          {/each}
        </div>
        <div class="lg pad"><span><i class="c-cost"></i>{t('Versato')}</span><span><i class="c-gain"></i>{t('Guadagno')}</span></div>
        <div class="tbl-wrap"><table class="tbl" use:mtable>
          <thead><tr><th>{t('Anno')}</th><th class="r">{t('Versato')}</th><th class="r">{t('Capitale')}</th><th class="r">{t('Netto tasse')}</th><th class="r">{t('In euro di oggi')}</th></tr></thead>
          <tbody>{#each pac.filter((x) => x.year && (x.year % (p.pacYears > 20 ? 5 : p.pacYears > 10 ? 2 : 1) === 0 || x.year === p.pacYears)) as row}
            <tr><td>{row.year}</td><td class="r num">{money(app.disp(row.contributed), cur, 0)}</td><td class="r num">{money(app.disp(row.capital), cur, 0)}</td><td class="r num">{money(app.disp(row.net), cur, 0)}</td><td class="r num muted">{money(app.disp(row.real), cur, 0)}</td></tr>
          {/each}</tbody>
        </table></div>
      </section>
    </div>
  </div>

{:else if tab === 'goal'}
  <div class="layout">
    <aside class="card inputs">
      <h3>{t('Obiettivo')}</h3>
      {@render numField(t('Capitale da raggiungere'), p.goal, (v) => (p.goal = v), { suffix: '€', step: 5000 })}
      {@render numField(t('Fra quanti anni'), p.goalYears, (v) => (p.goalYears = v), { suffix: t('anni'), min: 1, max: 60 })}
      <div class="f2">{@render numField(t('Capitale di partenza'), start, (v) => (p.start = v), { suffix: '€', step: 1000 })}{@render fromMarea(p.start == null, () => (p.start = null))}</div>
    </aside>
    <div class="out">
      <section class="card result">
        <div class="big"><span class="label">{t('Devi investire ogni mese')}</span><b class="num">{money(app.disp(need[1]), cur, 0)}</b>
          <span class="muted">{t('con rendimento medio del {r}%', { r: num(p.returns[1], 1) })}</span></div>
        <div class="scen">
          {#each need as n, i}
            <div class:on={i === 1}><span class="label">{[t('Pessimistico'), t('Medio'), t('Ottimistico')][i]} · {num(p.returns[i], 1)}%</span><b class="num">{money(app.disp(n), cur, 0)}</b><span class="faint">{t('al mese')}</span></div>
          {/each}
        </div>
        {#if monthly > 0}
          <p class="muted cmp">{monthly >= need[1] ? t('Con i {x} al mese che versi in media sei in linea con l’obiettivo.', { x: money(app.disp(monthly), cur, 0) }) : t('In media versi {x} al mese: ne servono {y} in più.', { x: money(app.disp(monthly), cur, 0), y: money(app.disp(need[1] - monthly), cur, 0) })}</p>
        {/if}
      </section>
    </div>
  </div>

{:else}
  <section class="card">
    <div class="card-h"><h2>{t('Scenari salvati')}</h2></div>
    {#if !saved.length}
      <div class="card-b muted">{t('Nessuno scenario salvato. Dal Piano FIRE usa “Salva scenario” per ritrovarlo qui.')}</div>
    {:else}
      <div class="tbl-wrap"><table class="tbl" use:mtable>
        <thead><tr><th>{t('Nome')}</th><th>{t('Salvato il')}</th><th class="r">{t('Mensile')}</th><th class="r">{t('Spesa')}</th><th class="r">{t('FIRE (medio)')}</th><th></th></tr></thead>
        <tbody>{#each saved as s, i}
          {@const f = simulateFire({ ...input, age: s.p.age, start: s.p.start ?? start, monthly: s.p.monthly ?? monthly, monthlyGrowth: s.p.growth, spend: s.p.spend, targetAge: s.p.targetAge, income: s.p.income, oneOff: s.p.oneOff, inflation: s.p.inflation, withdrawal: s.p.withdrawal, horizon: s.p.horizon }, s.p.returns[1])}
          <tr><td><b>{s.name}</b></td><td class="muted">{s.at}</td><td class="r num">{money(app.disp(s.p.monthly ?? monthly), cur, 0)}</td><td class="r num">{money(app.disp(s.p.spend), cur, 0)}</td>
            <td class="r num">{f.fireAge != null ? t('{n} anni', { n: f.fireAge }) : '—'}</td>
            <td class="r"><button class="btn sm" onclick={() => { p = { ...DEF, ...JSON.parse(JSON.stringify(s.p)) }; setTab('fire'); }}>{t('Apri')}</button>
              <button class="icon-btn" aria-label={t('Elimina')} onclick={() => { saved.splice(i, 1); persistSaved(); }}><Icon name="trash" size={14} /></button></td></tr>
        {/each}</tbody>
      </table></div>
    {/if}
  </section>
{/if}

<style>
  .page { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; margin-bottom: 20px; flex-wrap: wrap; }
  .page p { margin-top: 4px; font-size: 13.5px; }
  .layout { display: grid; grid-template-columns: 320px minmax(0, 1fr); gap: 18px; align-items: start; }
  .inputs { padding: 6px 18px 18px; display: grid; gap: 12px; position: sticky; top: 16px; }
  .inputs h3 { font-size: 13px; font-weight: 650; margin: 12px 0 0; padding-top: 12px; border-top: 1px solid var(--line); }
  .inputs h3:first-child { border-top: 0; padding-top: 6px; }
  .f { display: grid; gap: 5px; min-width: 0; }
  .in { display: flex; align-items: center; border: 1px solid var(--line-2); border-radius: var(--r-sm); background: var(--surface); min-height: 36px; }
  .in:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in oklab, var(--accent) 20%, transparent); }
  .in input { border: 0; background: transparent; min-width: 0; width: 100%; flex: 1; outline: none; box-shadow: none; font-variant-numeric: tabular-nums; }
  .in i { font-style: normal; color: var(--text-3); padding: 0 10px 0 2px; font-size: 13px; }
  .in.ro { background: var(--surface-2); padding-left: 10px; justify-content: space-between; }
  .in.ro b { font-weight: 400; }
  .hint2 { font-size: 11.5px; }
  .f2 { display: grid; gap: 3px; }
  .auto { font-size: 11.5px; color: var(--accent); display: inline-flex; gap: 4px; align-items: center; }
  .lnk { border: 0; background: none; padding: 0; color: var(--accent); font-size: 11.5px; text-align: left; cursor: pointer; }
  .pair { display: grid; grid-template-columns: 1fr 1.3fr auto; gap: 8px; align-items: end; }
  /* tre campi per riga: etichette, campi e note allineati anche se un'etichetta va a capo */
  .tri { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); grid-template-rows: auto auto auto; column-gap: 8px; row-gap: 5px; }
  .tri > .f { grid-row: span 3; grid-template-rows: subgrid; }
  .tri > .f > .label { align-self: end; line-height: 1.25; }
  .icon-btn { border: 0; background: transparent; color: var(--text-3); width: 32px; height: 36px; border-radius: var(--r-sm); display: grid; place-items: center; }
  .icon-btn:hover { background: var(--surface-2); color: var(--text); }
  .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
  .out { display: grid; gap: 18px; min-width: 0; grid-template-columns: minmax(0, 1fr); }
  .result { padding: 20px; display: grid; gap: 18px; }
  .big { display: grid; gap: 4px; }
  .big b { font-size: 34px; font-weight: 700; letter-spacing: -0.03em; line-height: 1.1; }
  .kpis { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
  .kpis div, .scen div { display: grid; gap: 3px; }
  .kpis b { font-size: 19px; font-weight: 650; }
  @media screen and (max-width: 760px) { .kpis { grid-template-columns: minmax(0, 1fr); gap: 8px; } .kpis div { grid-template-columns: minmax(0, 1fr) auto; align-items: baseline; gap: 10px; } .kpis b { font-size: 17px; text-align: right; } .scen { gap: 6px; } .scen div { padding: 8px; } .scen b { font-size: 16px; } }
  .scen { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
  .scen div { border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; }
  .scen div.on { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
  .scen b { font-size: 18px; }
  .cmp { font-size: 13.5px; }
  .lg { display: flex; gap: 14px; flex-wrap: wrap; font-size: 12px; color: var(--text-2); }
  .lg i { display: inline-block; width: 12px; height: 8px; border-radius: 2px; margin-right: 6px; vertical-align: 0; }
  .lg.pad { padding: 8px 20px 0; }
  .c-past { background: var(--text-2); } .c-mid { background: var(--accent); } .c-band { background: color-mix(in oklab, var(--accent) 22%, transparent); }
  .c-need { background: repeating-linear-gradient(90deg, var(--warn, oklch(70% 0.15 70)) 0 4px, transparent 4px 7px); }
  .c-cost { background: var(--invested); } .c-gain { background: var(--gain-line); }
  .chart { padding: 6px 20px 0; }
  .cw { position: relative; min-width: 0; overflow: hidden; }
  svg { display: block; cursor: crosshair; }
  .ax { font: 500 11.5px var(--font); fill: var(--text-3); }
  .grid { stroke: var(--line); stroke-dasharray: 2 4; }
  .z-acc { fill: color-mix(in oklab, var(--accent) 5%, transparent); }
  .z-fire { fill: color-mix(in oklab, var(--gain-line) 8%, transparent); }
  .zl { font: 600 11px var(--font); fill: var(--text-3); letter-spacing: 0.02em; }
  .band { fill: color-mix(in oklab, var(--accent) 16%, transparent); }
  .mid { fill: none; stroke: var(--accent); stroke-width: 2.4; }
  .past { fill: none; stroke: var(--text-2); stroke-width: 2; }
  .need { fill: none; stroke: var(--warn, oklch(70% 0.15 70)); stroke-width: 1.6; stroke-dasharray: 5 4; }
  .now { stroke: var(--line-2); stroke-dasharray: 3 3; }
  .cross { stroke: var(--line-2); }
  .dot { fill: var(--accent); stroke: var(--surface); stroke-width: 2; }
  .tip { position: absolute; top: 14px; transform: translateX(-50%); background: var(--surface); border: 1px solid var(--line-2); border-radius: var(--r); padding: 9px 12px; font-size: 12.5px; min-width: 210px; box-shadow: var(--shadow); pointer-events: none; }
  .tip b { display: block; color: var(--text-2); margin-bottom: 4px; }
  .tip div { display: flex; justify-content: space-between; gap: 12px; line-height: 1.7; }
  .bars { display: flex; align-items: flex-end; gap: 3px; height: 160px; padding: 12px 20px 0; }
  .bar { flex: 1; height: 100%; display: flex; flex-direction: column-reverse; min-width: 3px; }
  .bar i { display: block; } .bar .c { background: var(--invested); border-radius: 0 0 2px 2px; } .bar .g { background: var(--gain-line); border-radius: 2px 2px 0 0; }
  .r { text-align: right; }
  @media (max-width: 1080px) { .layout { grid-template-columns: 1fr; } .inputs { position: static; } }
  /* Piano FIRE in una sola schermata: dati a sinistra (scorrono solo se lo spazio non basta), grafico che riempie l'altezza */
  .fit { grid-template-columns: minmax(360px, 460px) minmax(0, 1fr); flex: 1 1 0 !important; min-height: 560px; align-items: stretch; }
  .fit .inputs { position: static; overflow-y: auto; align-content: start; gap: 10px; padding: 4px 16px 14px; }
  .fit .inputs h3 { margin-top: 6px; padding-top: 10px; }
  .g2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 12px; align-items: start; }
  .fit .out { grid-template-rows: auto minmax(0, 1fr); min-height: 0; gap: 14px; }
  .compact { padding: 16px 20px; gap: 14px; }
  .result.compact { container-type: inline-size; }
  .hero2 { display: grid; grid-template-columns: minmax(0, 0.9fr) minmax(0, 2fr); gap: 20px; align-items: end; }
  .hero2 .kpis b { white-space: nowrap; }
  @container (max-width: 860px) {
    .hero2 { grid-template-columns: minmax(0, 1fr); gap: 12px; }
    .hero2 .kpis { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  }
  @container (max-width: 860px) {
    .compact .big b { font-size: 26px; }
    .hero2 .kpis .label { font-size: 11.5px; line-height: 1.3; }
    .hero2 .kpis b { font-size: 16px; }
    .compact .scen b { font-size: 16px; }
  }
  @container (max-width: 400px) {
    .hero2 .kpis { grid-template-columns: minmax(0, 1fr); gap: 6px; }
    .hero2 .kpis div { grid-template-columns: minmax(0, 1fr) auto; align-items: baseline; gap: 10px; }
  }
  @media (max-width: 1440px) and (min-width: 1101px) { .fit { grid-template-columns: minmax(340px, 380px) minmax(0, 1fr); } }
  .compact .big b { font-size: 30px; }
  .compact .scen div { padding: 8px 12px; }
  .chartcard { display: flex; flex-direction: column; min-height: 0; }
  .chartcard .card-h { flex-wrap: wrap; gap: 10px; }
  .chartcard .chart { flex: 1 1 0; min-height: 0; overflow: hidden; padding-bottom: 10px; }
  .card-h h2 { display: flex; align-items: center; gap: 6px; }
  .info { color: var(--text-3); display: inline-grid; cursor: help; }
  .save { display: flex; gap: 8px; align-items: center; }
  .save input { width: 200px; min-height: 32px; min-width: 0; }
  @media screen and (max-width: 760px) { .save { flex-wrap: wrap; width: 100%; } .save input { flex: 1 1 140px; width: auto; } }
  @media (max-width: 1100px) { .fit { grid-template-columns: minmax(0, 1fr); flex: none !important; } .fit .out { grid-template-rows: auto auto; } .chartcard .chart { flex: none; height: 380px; } }
</style>
