<script lang="ts">
  import { t } from '../../i18n/index.svelte';
  import { EXCHANGES } from '../../core/markets';
  import { dateIt, money, num, qty } from '../../core/format';
  import { parseNum } from '../../core/parse';
  import { searchHits } from '../../market/resolve';
  import type { ImportRow } from '../../core/types';
  import Evidence from '../../ui/Evidence.svelte';
  import Icon from '../../ui/Icon.svelte';
  import type { TitleDesk, TitleRow } from './desk.svelte';

  let { desk, rows, onrecognize }: { desk: TitleDesk; rows: ImportRow[]; onrecognize: () => void } = $props();

  let all = $state('');
  const fmtNum = (v: number | null, d = 2) => (v == null ? '' : num(v, d));
  const parse = (s: string) => parseNum(s.trim());
  let q = $state<Record<string, string>>({});
  let hits = $state<Record<string, { symbol: string; name: string; exchange: string; type: string }[] | null>>({});
  async function find(alias: string) {
    hits = { ...hits, [alias]: null };
    const h = await searchHits(q[alias] || alias);
    hits = { ...hits, [alias]: h };
  }

  function pill(r: TitleRow) {
    const st = desk.status(r);
    if (st === 'busy') return { cls: 'busy', text: t('Verifico…') };
    if (st === 'skip') return { cls: 'mute', text: t('Escluso') };
    if (st === 'none') {
      if (r.fxMissing) return { cls: 'mute', text: t('Cambio non disponibile') };
      if (r.symbol && r.note === 'nodata') return { cls: 'bad', text: t('Nessuno storico') };
      if (r.note === 'badisin') return { cls: 'bad', text: t('ISIN non valido') };
      return { cls: 'bad', text: r.note === 'notfound' ? t('Non trovato') : t('Da collegare') };
    }
    const d = desk.details(r), ok = d.filter((x) => x.status === 'ok').length;
    return st === 'ok' ? { cls: 'ok', text: t('Verificato · {a} su {b}', { a: ok, b: d.length }) } : { cls: 'warn', text: t('Da controllare · {a} su {b}', { a: ok, b: d.length }) };
  }

  const done = $derived(desk.rows.filter((r) => r.skip || desk.status(r) === 'ok').length);
  const shiftLabel = (s: number | null) => (s == null ? '' : s === 0 ? t('stesso giorno') : s === 1 ? t('1 giorno lavorativo prima') : t('{n} giorni lavorativi prima', { n: s }));
</script>

<section class="card bar">
  <div class="fld">
    <label for="ex-all">{t('Borsa per tutti i titoli')}</label>
    <div class="row">
      <select id="ex-all" bind:value={all}>
        <option value="">{t('Scegli…')}</option>
        {#each EXCHANGES as e}<option value={e.id}>{e.name}</option>{/each}
      </select>
      <button class="btn" disabled={!all || desk.busy} onclick={() => desk.setAll(all)}>{t('Applica')}</button>
    </div>

  </div>
  <div class="fld">
    <label for="fee-all">{t('Commissione per operazione')}</label>
    <div class="row"><input id="fee-all" type="text" inputmode="decimal" placeholder={t('Dal file')} bind:value={desk.fee} /><span class="unit">€</span></div>
    <span class="hint">{t('Se l’importo nel file include le commissioni, indica quanto paghi per ordine.')}</span>
  </div>
  <div class="fld end">
    <span class="sum"><b class="num">{done}</b> {t('di {n} titoli pronti', { n: desk.rows.length })}</span>
    <button class="btn" disabled={desk.busy} onclick={onrecognize}>
      <Icon name="refresh" size={15} />{desk.progress ? t('Riconosco {a} di {b}…', { a: desk.progress.done + 1, b: desk.progress.total }) : t('Riconosci i mancanti')}
    </button>
  </div>
</section>

<section class="card">
  <div class="tbl-wrap">
    <table class="tt">
      <colgroup><col /><col style="width:168px" /><col style="width:124px" /><col style="width:150px" /><col style="width:84px" /><col style="width:112px" /><col style="width:176px" /><col style="width:44px" /></colgroup>
      <thead><tr>
        <th>{t('Titolo nel file')}</th><th>{t('Borsa')}</th><th>{t('Ticker')}</th><th>{t('ISIN')}</th><th class="n">{t('TER %')}</th><th class="n">{t('Prezzo oggi')}</th><th>{t('Verifica')}</th><th><span class="sr">{t('Dettagli')}</span></th>
      </tr></thead>
      <tbody>
        {#each desk.rows as r (r.alias)}
          {@const p = pill(r)}
          <tr class:skip={r.skip} class:open={r.open}>
            <td class="ttl">
              <b title={r.alias}>{r.alias}</b>
              <input type="text" class="nm" value={r.name} disabled={r.skip} spellcheck="false" placeholder={t('Nome del titolo')} title={r.name} aria-label={t('Nome di {x}', { x: r.alias })} onchange={(e) => desk.setName(r, e.currentTarget.value)} />
              {#if r.signals.length && !r.busy}<Evidence signals={r.signals} limit={5} />{/if}
            </td>
            <td><select value={r.exId} disabled={r.skip} class:lk={r.locks.exId} aria-label={t('Borsa di {x}', { x: r.alias })} onchange={(e) => desk.setExchange(r, e.currentTarget.value)}>
              <option value="">–</option>{#each EXCHANGES as e}<option value={e.id}>{t(e.short)}</option>{/each}
            </select></td>
            <td><input type="text" class="mono" class:lk={r.locks.symbol} value={r.symbol} disabled={r.skip} spellcheck="false" aria-label={t('Ticker di {x}', { x: r.alias })}
              onchange={(e) => desk.setTicker(r, e.currentTarget.value)} /></td>
            <td><input type="text" class="mono" class:lk={r.locks.isin} class:yel={desk.isinWarn(r) || r.note === 'badisin'} value={r.isin} disabled={r.skip} spellcheck="false" maxlength="12" aria-label={t('ISIN di {x}', { x: r.alias })}
              title={desk.isinWarn(r) ? t('La fonte indica {x}. Uso il tuo valore.', { x: r.ref.isin ?? '' }) : ''}
              onchange={(e) => desk.setIsin(r, e.currentTarget.value)} /></td>
            <td class="n"><input type="text" inputmode="decimal" class="n" class:lk={r.locks.ter} class:yel={desk.terWarn(r)} value={r.ter} disabled={r.skip} placeholder="–" aria-label={t('TER di {x}', { x: r.alias })}
              title={desk.terWarn(r) ? t('Borsa Italiana indica {x}%. Uso il tuo valore.', { x: num(r.ref.ter ?? 0, 2) }) : ''}
              onchange={(e) => desk.setTer(r, e.currentTarget.value)} /></td>
            <td class="n num">{r.price != null ? money(r.price, r.currency || 'EUR', 2) : '–'}</td>
            <td><span class="pill {p.cls}">{p.text}</span></td>
            <td class="n"><button class="ic" aria-expanded={r.open} aria-label={t('Operazioni di {x}', { x: r.alias })} onclick={() => (r.open = !r.open)}><Icon name="down" size={16} /></button></td>
          </tr>
          {#if r.open}
            {@const det = desk.details(r)}
            <tr class="sub"><td colspan="8">
              <div class="panel">
                <div class="ptop">
                  {#if r.shift != null && r.hist}<span class="hint">{t('Confronto con i prezzi di borsa: {x}.', { x: shiftLabel(r.shift) })}</span>{/if}
                  <span class="grow"></span>
                  {#if Object.values(r.locks).some(Boolean)}<button class="btn sm" onclick={() => desk.unlock(r)}><Icon name="reset" size={14} />{t('Automatico')}</button>{/if}
                  {#if r.alternatives.length}
                    <select aria-label={t('Alternative per {x}', { x: r.alias })} onchange={(e) => { if (e.currentTarget.value) desk.setTicker(r, e.currentTarget.value); }}>
                      <option value="">{t('Alternative ({n})', { n: r.alternatives.length })}</option>
                      {#each r.alternatives as a}<option value={a.symbol}>{a.symbol} · {a.name} · {a.matched}/{a.total}</option>{/each}
                    </select>
                  {/if}
                  <label class="chk"><input type="checkbox" bind:checked={r.skip} />{t('Non collegare ora')}</label>
                </div>
                {#if !r.symbol || r.note}
                  <div class="find">
                    <input type="search" placeholder={t('Cerca per nome, ISIN o ticker')} value={q[r.alias] ?? r.alias} aria-label={t('Cerca {x}', { x: r.alias })}
                      oninput={(e) => (q = { ...q, [r.alias]: e.currentTarget.value })} onkeydown={(e) => { if (e.key === 'Enter') find(r.alias); }} />
                    <button class="btn" onclick={() => find(r.alias)}><Icon name="search" size={15} />{t('Cerca')}</button>
                  </div>
                  {#if r.alias in hits}
                    {#if hits[r.alias] == null}<p class="hint">{t('Cerco…')}</p>
                    {:else if !hits[r.alias]!.length}<p class="hint">{t('Nessun risultato. Prova con l’ISIN o il ticker.')}</p>
                    {:else}
                      <div class="hits">{#each hits[r.alias]! as h (h.symbol)}
                        <button class="hit" onclick={() => { hits = { ...hits, [r.alias]: [] }; desk.setTicker(r, h.symbol); }}><b class="mono">{h.symbol}</b><span>{h.name}</span><span class="faint">{h.exchange} · {h.type}</span></button>
                      {/each}</div>
                    {/if}
                  {/if}
                {/if}
                <table class="trades">
                  <thead><tr><th>{t('Data')}</th><th>{t('Operazione')}</th><th class="n">{t('Quantità')}</th><th class="n">{t('Importo')}</th><th class="n">{t('Prezzo')}</th><th class="n">{t('Commissioni')}</th><th class="n">{t('Range del giorno')}</th></tr></thead>
                  <tbody>
                    {#each r.idx as i, k}
                      {@const x = rows[i]}
                      {@const ef = desk.effective(i)}
                      {@const d = det[k]}
                      {@const e = desk.edits[i] || {}}
                      <tr>
                        <td class="num">{dateIt(x.date)}</td>
                        <td>{x.kind === 'sell' ? t('Vendita') : t('Acquisto')}</td>
                        <td class="n num">{qty(x.quantity ?? 0)}</td>
                        <td class="n num">{money(Math.abs(x.amount), x.currency, 2)}</td>
                        <td class="n"><input type="text" inputmode="decimal" class="n" class:yel={d?.status === 'bad'} class:ed={e.price != null}
                          value={fmtNum(ef.price, 4)} placeholder="–" aria-label={t('Prezzo del {d}', { d: dateIt(x.date) })}
                          title={d?.status === 'bad' && d.low != null ? t('Fuori dal range del giorno ({a} – {b}). Uso il tuo valore.', { a: num(d.low, 4), b: num(d.high ?? 0, 4) }) : ''}
                          onchange={(ev) => { const v = parse(ev.currentTarget.value); desk.edits = { ...desk.edits, [i]: v == null ? {} : { price: v } }; }} /></td>
                        <td class="n"><input type="text" inputmode="decimal" class="n" class:ed={e.fee != null}
                          value={fmtNum(ef.fee)} placeholder="–" aria-label={t('Commissioni del {d}', { d: dateIt(x.date) })}
                          onchange={(ev) => { const v = parse(ev.currentTarget.value); desk.edits = { ...desk.edits, [i]: v == null ? {} : { fee: v } }; }} /></td>
                        <td class="n num rng">
                          {#if !d}<span class="faint">–</span>
                          {:else if d.status === 'missing'}<span class="faint">{t('Nessun dato')}</span>
                          {:else}<span class:bad={d.status === 'bad'}>{num(d.low ?? 0, 4)} – {num(d.high ?? 0, 4)}</span>{/if}
                        </td>
                      </tr>
                    {/each}
                  </tbody>
                </table>
                {#if r.log.length}
                  <details class="log"><summary>{t('Dettagli della verifica')}</summary><pre>{r.log.join('\n')}</pre></details>
                {/if}
              </div>
            </td></tr>
          {/if}
        {/each}
      </tbody>
    </table>
  </div>
</section>

<style>
  .ttl .nm { min-height: 24px; padding: 0 6px; margin: 0 -6px; border-color: transparent; background: transparent; color: var(--text-2); font-size: 13px; width: calc(100% + 12px); text-overflow: ellipsis; }
  .ttl .nm:hover { border-color: var(--line-2); } .ttl .nm:focus { border-color: var(--accent); background: var(--surface); }
  .lk { border-color: var(--accent) !important; }
  .bar { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) auto; gap: 18px 28px; padding: 18px 20px; align-items: start; }
  .fld { display: grid; gap: 6px; min-width: 0; }
  .fld label { font-size: 13px; font-weight: 600; }
  .fld .row { display: flex; gap: 8px; align-items: center; }
  .fld select, .fld input { min-height: 36px; }
  .fld input { width: 120px; text-align: right; }
  .unit { color: var(--text-2); font-size: 13px; }
  .fld.end { justify-items: end; align-self: center; gap: 10px; }
  .sum { font-size: 13px; color: var(--text-2); } .sum b { color: var(--text); font-size: 15px; }
  .tt { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 13.5px; }
  .tt th { text-align: left; font-size: 12px; font-weight: 600; color: var(--text-2); padding: 12px 8px; border-bottom: 1px solid var(--line); white-space: nowrap; }
  .tt th:first-child, .tt td:first-child { padding-left: 20px; }
  .tt th:last-child, .tt td:last-child { padding-right: 14px; }
  .tt td { padding: 9px 8px; border-bottom: 1px solid var(--line); vertical-align: middle; }
  .tt .n { text-align: right; }
  .tt tr.skip > td:not(:last-child) { opacity: 0.5; }
  .tt tr.open > td { border-bottom-color: transparent; }
  .tt select, .tt input { width: 100%; min-height: 32px; font-size: 13px; padding-inline: 8px; }
  .mono { font-family: var(--mono, ui-monospace, monospace); font-size: 12.5px; letter-spacing: 0.01em; text-transform: uppercase; }
  input.n { text-align: right; font-variant-numeric: tabular-nums; }
  .ttl { min-width: 0; }
  .ttl b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ttl b { font-weight: 600; text-transform: capitalize; }
  .yel { background: color-mix(in oklab, var(--warn) 16%, var(--surface)) !important; border-color: color-mix(in oklab, var(--warn) 70%, var(--line-2)) !important; }
  .ed { font-weight: 600; }
  .pill { display: inline-flex; align-items: center; height: 26px; padding: 0 10px; border-radius: var(--r); font-size: 12px; font-weight: 600; white-space: nowrap; }
  .pill.ok { background: var(--gain-soft); color: var(--gain); }
  .pill.warn { background: color-mix(in oklab, var(--warn) 18%, transparent); color: color-mix(in oklab, var(--warn) 75%, var(--text)); }
  .pill.bad { background: color-mix(in oklab, var(--loss) 12%, transparent); color: var(--loss); }
  .pill.mute, .pill.busy { background: var(--surface-3); color: var(--text-2); }
  .ic { width: 30px; height: 30px; display: grid; place-items: center; border: 0; border-radius: 8px; background: none; color: var(--text-2); cursor: pointer; }
  .ic:hover { background: var(--surface-3); }
  .ic[aria-expanded='true'] :global(svg) { transform: rotate(180deg); }
  .ic :global(svg) { transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1); }
  .sub > td { padding: 0 14px 14px 20px; background: var(--surface-2, var(--surface)); }
  .panel { display: grid; gap: 10px; padding-top: 12px; }
  .ptop { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
  .ptop select { width: auto; max-width: 360px; }
  .grow { flex: 1; }
  .chk { display: inline-flex; gap: 6px; align-items: center; font-size: 13px; color: var(--text-2); }
  .chk input { width: auto; min-height: 0; }
  .trades { width: 100%; border-collapse: collapse; font-size: 13px; }
  .trades th { font-size: 11.5px; color: var(--text-3); font-weight: 600; text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--line); }
  .trades td { padding: 5px 8px; border-bottom: 1px solid var(--line); }
  .trades tr:last-child td { border-bottom: 0; }
  .trades .n { text-align: right; }
  .trades input { width: 112px; min-height: 30px; }
  .rng { white-space: nowrap; color: var(--text-2); }
  .rng .bad { color: color-mix(in oklab, var(--warn) 75%, var(--text)); }
  .find { display: flex; gap: 8px; max-width: 560px; }
  .find input { flex: 1; min-height: 34px; }
  .hits { display: grid; gap: 2px; max-width: 760px; }
  .hit { display: grid; grid-template-columns: 110px minmax(0, 1fr) auto; gap: 12px; align-items: center; text-align: left; border: 0; background: none; padding: 7px 10px; border-radius: 8px; font-size: 13px; color: var(--text); cursor: pointer; }
  .hit:hover, .hit:focus-visible { background: var(--surface-3); }
  .hit span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .log summary { font-size: 12.5px; color: var(--text-2); cursor: pointer; }
  .log pre { font-size: 11.5px; max-height: 220px; overflow: auto; background: var(--surface); border: 1px solid var(--line); border-radius: 8px; padding: 10px; white-space: pre-wrap; }
  @media (max-width: 1100px) {
    .bar { grid-template-columns: 1fr; } .fld.end { justify-items: start; }
    .tt { table-layout: auto; min-width: 980px; }
  }
</style>
