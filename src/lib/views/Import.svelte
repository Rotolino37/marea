<script lang="ts">
  import { mtable } from '../ui/mtable';
  import { t, tk } from '../i18n/index.svelte';
  import { app } from '../stores/app.svelte';
  import { buildRows, groupRows, type BuildResult } from '../core/build';
  import { autoMap, detectFormat, detectHeader, headersOf, isComplete, signatureOf, type BankFormat, type Mapping } from '../core/detect';
  import { dateIt, money, qty } from '../core/format';
  import { readGrid, UnsupportedFileError } from '../core/grid';
  import type { Grid } from '../core/parse';
  import { statementInfo } from '../core/statement';
  import { KINDS, KIND_LABEL, type ImportRow, type Kind, type Tx } from '../core/types';
  import { ensureAccount, findDuplicates, importRows, linkAlias, setTer, undoImport } from '../data/repo';
  import Dialog from '../ui/Dialog.svelte';
  import Icon from '../ui/Icon.svelte';
  import LinkDialog from '../ui/LinkDialog.svelte';
  import Columns from './import/Columns.svelte';
  import Titles from './import/Titles.svelte';
  import { TitleDesk } from './import/desk.svelte';
  import { exchangeByCode } from '../core/markets';

  type Step = 1 | 2 | 3 | 4 | 5 | 6;
  let step = $state<Step>(1);
  let over = $state(false);
  let busy = $state(false);
  let fileName = $state('');
  let grid = $state<Grid>([]);
  let hdr = $state(0);
  let headers = $state<string[]>([]);
  let map = $state<Mapping>({});
  let format = $state<BankFormat | null>(null);
  let fromProfile = $state(false);
  let skippedColumns = $state(false);
  let sig = $state('');
  let rules = $state<Record<string, Kind>>({});
  let accSel = $state<string>(app.accounts[0] ? String(app.accounts[0].id) : 'new');
  let accName = $state('');
  let built = $state<BuildResult | null>(null);
  let dup = $state<Set<number>>(new Set());
  let confirmed = $state<Set<string>>(new Set());
  let edits = $state<Record<number, { alias?: string; quantity?: number | null }>>({});
  let opening = $state(false);
  let result = $state<{ added: number; duplicates: number; skippedPending: number; linked: number; aliases: { alias: string; isin: string | null; exchange: string | null }[] } | null>(null);
  let linkOpen = $state(false);
  let linkTarget = $state<{ alias: string; isin: string | null; exchange: string | null }>({ alias: '', isin: null, exchange: null });
  let undoId = $state<number | null>(null);
  let undoOpen = $state(false);
  const desk = new TitleDesk();
  let recognized = false;

  const complete = $derived(isComplete(map));
  const preview = $derived(complete ? buildRows(grid, hdr, headers, map, rules) : null);
  const info = $derived(grid.length ? statementInfo(grid, hdr) : { closing: null, from: null, to: null });

  async function onFile(f: File) {
    busy = true;
    try {
      const r = await readGrid(await f.arrayBuffer(), f.name);
      if (r.grid.length < 2) throw new Error(t('Il file è vuoto.'));
      fileName = f.name; grid = r.grid;
      const h = detectHeader(r.grid);
      hdr = h >= 0 ? h : 0;
      applyHeader();
      if (!accName) accName = format?.name || t('Conto principale');
      if (!app.accounts.length) accSel = 'new';
      else if (format) { const a = app.accounts.find((x) => x.name.toLowerCase().includes(format!.name.toLowerCase())); if (a) accSel = String(a.id); }
      recognized = false; desk.rows = []; desk.edits = {}; desk.fee = ''; desk.shift = null;
      if ((fromProfile || format) && complete) { skippedColumns = true; await toReview(); } else { skippedColumns = false; step = 2; }
    } catch (e) {
      app.toast(e instanceof UnsupportedFileError ? e.message : t('Impossibile leggere il file: {e}', { e: (e as Error).message }), 'bad');
    } finally { busy = false; }
  }

  function applyHeader() {
    headers = headersOf(grid, hdr);
    sig = signatureOf(headers);
    format = detectFormat(headers);
    const prof = app.profiles.find((p) => p.signature === sig);
    fromProfile = false;
    map = autoMap(headers, grid, hdr);
    rules = {};
    if (prof) {
      try { const m = JSON.parse(prof.mapping); if (m && Object.keys(m).length) { map = m; fromProfile = true; } } catch {}
      try { rules = JSON.parse(prof.rules || '{}') || {}; } catch {}
    }
  }

  const accountId = () => (accSel === 'new' ? null : +accSel);

  async function toReview() {
    built = buildRows(grid, hdr, headers, map, rules);
    await refreshDup();
    confirmed = new Set(); edits = {};
    step = 3;
    top();
  }
  async function refreshDup() {
    const id = accountId();
    dup = id && built ? await findDuplicates(app.db!, id, built.rows) : new Set();
  }
  const top = () => document.getElementById('main')?.scrollTo({ top: 0 });

  function rebuild() { built = buildRows(grid, hdr, headers, map, rules); }

  const rows = $derived.by(() => (built ? built.rows.map((r, i) => (edits[i] ? { ...r, ...edits[i], sure: r.sure || !!(edits[i].alias && edits[i].quantity) } : r)) : []));
  const newIdx = $derived(rows.map((_, i) => i).filter((i) => !dup.has(i)));
  const newRows = $derived(newIdx.map((i) => rows[i]));
  const live = $derived(newIdx.filter((i) => !rows[i].pending));
  const groups = $derived(groupRows(newRows.filter((r) => !r.pending)));
  const pending = $derived(newRows.filter((r) => r.pending).length);
  const toConfirm = $derived(groups.filter((g) => !g.sure && !confirmed.has(g.key)));
  const incomplete = $derived(live.filter((i) => { const r = rows[i]; return (r.kind === 'buy' || r.kind === 'sell') && !(r.quantity && r.alias); }));
  const canContinue = $derived(newRows.some((r) => !r.pending && r.kind !== 'ignore') && !toConfirm.length && !incomplete.length);
  const kindCount = $derived(newRows.filter((r) => !r.pending && r.kind !== 'ignore').reduce<Record<string, number>>((a, r) => ((a[r.kind] = (a[r.kind] || 0) + 1), a), {}));
  const span = $derived.by(() => { const d = rows.map((r) => r.date).sort(); return d.length ? { from: d[0], to: d[d.length - 1] } : null; });
  const linkedSet = $derived(new Set(app.aliases.filter((a) => a.instrument_id).map((a) => a.alias)));

  function setGroupKind(key: string, k: Kind) {
    rules = { ...rules, [key]: k };
    confirmed = new Set([...confirmed, key]);
    rebuild();
  }

  function asTx(idx: number[]): Tx[] {
    return idx.map((i, n) => {
      const x = rows[i];
      const p = desk.point(i);
      return { id: -1 - n, account_id: accountId() ?? 0, import_id: 0, date: x.date, value_date: x.valueDate, amount: x.amount, currency: x.currency, description: x.description, full_desc: x.fullDesc,
        kind: x.kind, alias: x.alias, isin: x.isin, exchange: x.exchange, quantity: x.quantity, price: p.price, fee: p.fee, tax: x.tax, ord: n, fingerprint: '' } as Tx;
    });
  }

  function recognize() {
    const home = app.homeSuffixes();
    const pref = format?.id === 'fineco' || format?.id === 'directa' ? ['.MI'] : format?.id === 'scalable' || format?.id === 'traderepublic' ? ['.DE'] : [];
    desk.recognize((row) => asTx(row.idx), { prefer: [...new Set([...pref, ...home])], acct: 'EUR' });
  }

  async function toTitles() {
    desk.setup(rows, live, linkedSet);
    for (const r of desk.rows) {
      const x = rows[r.idx[0]];
      if (!r.isin && x.isin) { r.isin = x.isin; r.ref.isin = r.ref.isin ?? null; }
      const ex = exchangeByCode(r.idx.map((i) => rows[i].exchange).find(Boolean));
      if (ex && !r.exId) r.exId = ex.id;
    }
    step = desk.rows.length ? 4 : 5;
    top();
    if (desk.rows.length && !recognized) { recognized = true; recognize(); }
  }

  const fileFee = (i: number) => rows[i].fee != null;
  const tradeRow = (r: ImportRow) => r.kind === 'buy' || r.kind === 'sell';
  function finalRows(): ImportRow[] {
    const globalFee = desk.fee.trim() !== '';
    return newIdx.map((i) => {
      const r = rows[i];
      if (!tradeRow(r) || r.pending) return r;
      const e = desk.edits[i];
      if (e?.fee == null && e?.price == null && !(globalFee && !fileFee(i))) return r;
      const ef = desk.effective(i);
      return { ...r, price: ef.price ?? r.price, fee: ef.fee != null ? Math.abs(ef.fee) : r.fee };
    });
  }

  const ready = $derived(desk.rows.filter((r) => !r.skip && r.symbol && r.hist));
  const later = $derived(desk.rows.filter((r) => r.skip || !r.symbol || !r.hist));
  const existingCash = $derived.by(() => { const id = accountId(); return id ? app.tx.filter((x) => x.account_id === id && x.kind !== 'ignore').reduce((s, x) => s + x.amount, 0) : 0; });
  const newCash = $derived(live.filter((i) => rows[i].kind !== 'ignore').reduce((s, i) => s + rows[i].amount, 0));
  const computed = $derived(existingCash + newCash);
  const diff = $derived(info.closing != null ? +(info.closing - computed).toFixed(2) : null);
  const openDate = $derived.by(() => { const f = info.from || span?.from; if (!f) return null; const d = new Date(Date.parse(f) - 864e5); return d.toISOString().slice(0, 10); });

  async function doImport() {
    busy = true;
    try {
      const id = accountId() ?? (await ensureAccount(app.db!, accName || format?.name || t('Conto principale')));
      const out = finalRows();
      if (opening && diff && openDate) out.unshift({ i: -1, date: openDate, valueDate: openDate, description: t('Saldo iniziale'), fullDesc: t('Saldo iniziale ricostruito dal saldo finale della banca'), amount: diff, currency: 'EUR', kind: 'other', sure: true, group: 'saldo iniziale', alias: null, isin: null, ticker: null, exchange: null, quantity: null, price: null, fee: null, tax: null, pending: false } as ImportRow);
      const r = await importRows(app.db!, {
        accountId: id, filename: fileName, format: format?.id || null, rows: out,
        profile: { signature: sig, mapping: map, rules, name: format?.name || fileName },
      });
      let linked = 0;
      for (const row of ready) {
        const instId = await linkAlias(app.db!, row.alias, { symbol: row.symbol, name: row.name || null, isin: row.isin || null, exchange: null, currency: row.currency, fund_currency: row.fund, type: row.type });
        const ter = parseFloat(row.ter.replace(',', '.'));
        if (Number.isFinite(ter)) await setTer(app.db!, instId, ter);
        linked++;
      }
      await app.reload();
      const aliases = later.map((x) => ({ alias: x.alias, isin: x.isin || rows[x.idx[0]].isin, exchange: rows[x.idx[0]].exchange }));
      result = { ...r, linked, aliases };
      step = 6;
      top();
      app.refreshMarket(true, true);
    } catch (e) { app.toast(t('Importazione non riuscita: {e}', { e: (e as Error).message }), 'bad'); }
    finally { busy = false; }
  }

  function reset() { step = 1; built = null; result = null; grid = []; fileName = ''; desk.rows = []; desk.edits = {}; opening = false; }
  const stillUnlinked = $derived(result ? result.aliases.filter((a) => !app.aliases.find((x) => x.alias === a.alias && x.instrument_id)) : []);
  const STEPS = [tk('File'), tk('Colonne'), tk('Movimenti'), tk('Titoli'), tk('Conferma')];
  const stepDone = (i: number) => step > i + 1 || (i === 1 && skippedColumns && step > 1);
</script>

<header class="page">
  <div><h1>{t("Importa movimenti")}</h1><p class="muted">{t("Excel o CSV di qualsiasi banca o broker. I movimenti già presenti vengono riconosciuti e saltati.")}</p></div>
</header>

<ol class="steps">
  {#each STEPS as s, i}<li class:on={step === i + 1} class:done={stepDone(i)}><b>{#if stepDone(i)}<Icon name="check" size={13} />{:else}{i + 1}{/if}</b>{t(s)}</li>{/each}
</ol>

{#if step === 1}
  <label class="drop" class:over data-tour="dropzone"
    ondragover={(e) => { e.preventDefault(); over = true; }} ondragleave={() => (over = false)}
    ondrop={(e) => { e.preventDefault(); over = false; const f = e.dataTransfer?.files[0]; if (f) onFile(f); }}>
    <div class="ico"><Icon name="upload" size={26} /></div>
    <h2>{busy ? t('Leggo il file…') : t('Trascina qui l’estratto conto')}</h2>
    <p class="muted">{t("oppure")} <u>{t("scegli un file")}</u> · .xlsx, .csv</p>
    <input type="file" class="sr" accept=".xlsx,.xlsm,.csv,.txt,.tsv,.xls" onchange={(e) => { const f = e.currentTarget.files?.[0]; if (f) onFile(f); e.currentTarget.value = ''; }} />
  </label>
  <div class="formats">
    <span class="label">{t("Formati riconosciuti")}</span>
    <div>{#each ['Fineco', 'DEGIRO', 'Scalable Capital', 'Trade Republic', 'Revolut', 'Directa'] as b}<span class="tag">{b}</span>{/each}<span class="faint">{t("e ogni file con data, descrizione e importo")}</span></div>
  </div>

  {#if app.imports.length}
    <section class="card">
      <div class="card-h"><h2>{t("Importazioni precedenti")}</h2></div>
      <div class="tbl-wrap"><table class="tbl" use:mtable>
        <thead><tr><th>{t("Data")}</th><th>{t("File")}</th><th class="n">{t("Righe")}</th><th class="n">{t("Aggiunte")}</th><th class="n">{t("Già presenti")}</th><th><span class="sr">{t("Azioni")}</span></th></tr></thead>
        <tbody>{#each app.imports as i}
          <tr><td class="num">{dateIt(i.at.slice(0, 10))} {i.at.slice(11, 16)}</td><td>{i.filename}</td><td class="n num">{i.rows_total}</td><td class="n num">{i.rows_new}</td><td class="n num">{i.rows_dup}</td>
          <td class="n"><button class="btn sm danger" onclick={() => { undoId = i.id; undoOpen = true; }}>{t("Annulla")}</button></td></tr>
        {/each}</tbody>
      </table></div>
    </section>
  {/if}

{:else if step === 2}
  <div class="stack">
    {#if format}<div class="banner ok"><Icon name="check" /><div><b>{t('Formato {x} riconosciuto.', { x: format.name })}</b> {format.note ? t(format.note) : ''}</div></div>
    {:else}<div class="banner"><Icon name="info" /><div>{t("Formato non riconosciuto: ho associato le colonne per nome. Controlla i campi evidenziati.")}</div></div>{/if}

    <section class="card hdrrow">
      <label for="hdr">{t("Riga delle intestazioni")}</label>
      <input id="hdr" type="number" min="1" value={hdr + 1} onchange={(e) => { hdr = Math.max(0, (+e.currentTarget.value || 1) - 1); applyHeader(); }} />
      <span class="hint clip">{headers.filter(Boolean).slice(0, 8).join(' · ')}</span>
    </section>

    <Columns {grid} {hdr} {headers} bind:map onchange={() => (fromProfile = false)} />

    {#if preview}
      <section class="card">
        <div class="card-h"><h2>{t("Anteprima")}</h2><span class="hint">{t('{n} righe lette', { n: preview.rows.length })}{preview.skipped ? ', ' + t('{n} saltate (senza data o importo)', { n: preview.skipped }) : ''}</span></div>
        <div class="tbl-wrap"><table class="tbl" use:mtable>
          <thead><tr><th>{t("Data")}</th><th>{t("Descrizione")}</th><th>{t("Titolo")}</th><th class="n">{t("Quantità")}</th><th class="n">{t("Importo")}</th><th>{t("Tipo")}</th></tr></thead>
          <tbody>{#each preview.rows.slice(-6).reverse() as r}
            <tr><td class="num">{dateIt(r.date)}</td><td class="clip">{r.description}</td><td>{r.alias || ''}</td><td class="n num">{r.quantity ? qty(r.quantity) : ''}</td><td class="n num">{money(r.amount, r.currency, 2, true)}</td><td><span class="tag {r.sure ? '' : 'warn'}">{t(KIND_LABEL[r.kind])}{r.sure ? '' : '?'}</span></td></tr>
          {/each}</tbody>
        </table></div>
      </section>
    {:else}
      <div class="banner bad"><Icon name="alert" /><div>{t("Servono almeno la data, una descrizione e l'importo (oppure entrate e uscite, oppure quantità e prezzo).")}</div></div>
    {/if}

    <div class="actions"><button class="btn" onclick={reset}><Icon name="back" size={15} />{t("Cambia file")}</button><span class="grow"></span>
      <button class="btn primary" disabled={!preview || !preview.rows.length} onclick={() => { skippedColumns = false; toReview(); }}>{t("Continua")}<Icon name="arrow" size={15} /></button></div>
  </div>

{:else if step === 3 && built}
  <div class="stack">
    <section class="card summary">
      <div class="sline">
        <span class="file"><Icon name="check" size={15} /><b>{format?.name || t('File')}</b></span>
        <span>{fileName}</span>
        <span>{t('{n} movimenti', { n: rows.length })}</span>
        {#if span}<span>{t('dal {a} al {b}', { a: dateIt(span.from), b: dateIt(span.to) })}</span>{/if}
        <span class="grow"></span>
        <button class="link" onclick={() => (step = 2)}>{t('Modifica colonne')}</button>
      </div>
      <div class="acc">
        <label for="acc">{t("Conto")}</label>
        <select id="acc" bind:value={accSel} onchange={refreshDup}>
          {#each app.accounts as a}<option value={String(a.id)}>{a.name}</option>{/each}
          <option value="new">{t("Nuovo conto…")}</option>
        </select>
        {#if accSel === 'new'}<input type="text" bind:value={accName} placeholder={t("Nome del conto (es. Fineco)")} aria-label={t("Nome del nuovo conto")} />{/if}
      </div>
    </section>

    <div class="stats">
      <div><span>{t("Nuovi")}</span><b class="num up">{newRows.length - pending}</b></div>
      <div><span>{t("Già presenti")}</span><b class="num">{dup.size}</b></div>
      {#if pending}<div><span>{t("Non contabilizzati")}</span><b class="num">{pending}</b></div>{/if}
      {#if built.skipped}<div><span>{t("Senza data o importo")}</span><b class="num">{built.skipped}</b></div>{/if}
    </div>
    {#if pending}<div class="banner"><Icon name="info" /><div>{t('{n} movimenti risultano non ancora contabilizzati o annullati: li salto. Li importerai dal prossimo estratto, quando saranno definitivi.', { n: pending })}</div></div>{/if}
    {#if !newRows.length}<div class="banner warn"><Icon name="info" /><div>{t("Nessun movimento nuovo: il database è già aggiornato con questo file.")}</div></div>{/if}

    {#if toConfirm.length}
      <section class="card attention">
        <div class="card-h"><h2>{t("Da confermare")}</h2><span class="hint">{t("Non sono sicuro del tipo di questi movimenti: indicamelo e lo ricorderò per le prossime importazioni.")}</span></div>
        <div class="groups">
          {#each toConfirm as g (g.key)}
            <div class="grp">
              <div class="gtxt"><b>{g.label}</b><span class="faint">{g.count === 1 ? t('1 movimento') : t('{n} movimenti', { n: g.count })} · {t('totale {x}', { x: money(g.total, 'EUR', 2, true) })} · {t('es.')} “{g.sample}”</span></div>
              <select value={g.kind} onchange={(e) => setGroupKind(g.key, e.currentTarget.value as Kind)} aria-label={t('Tipo per {x}', { x: g.label })}>{#each KINDS as k}<option value={k}>{t(KIND_LABEL[k])}</option>{/each}</select>
              <button class="btn sm" onclick={() => setGroupKind(g.key, g.kind)}>{t("Va bene")}</button>
            </div>
          {/each}
        </div>
      </section>
    {/if}

    {#if incomplete.length}
      <section class="card attention">
        <div class="card-h"><h2>{t("Operazioni su titoli da completare")}</h2><span class="hint">{t("Indica titolo e quantità, oppure cambia il tipo del gruppo.")}</span></div>
        <div class="tbl-wrap"><table class="tbl" use:mtable>
          <thead><tr><th>{t("Data")}</th><th>{t("Descrizione")}</th><th class="n">{t("Importo")}</th><th>{t("Titolo")}</th><th class="n">{t("Quantità")}</th></tr></thead>
          <tbody>{#each incomplete.slice(0, 50) as i}
            {@const r = rows[i]}
            <tr><td class="num">{dateIt(r.date)}</td><td class="clip">{r.fullDesc || r.description}</td><td class="n num">{money(r.amount, r.currency, 2, true)}</td>
              <td><input type="text" value={r.alias || ''} placeholder={t("Nome o ISIN")} onchange={(e) => (edits = { ...edits, [i]: { ...edits[i], alias: e.currentTarget.value.trim() } })} aria-label={t("Titolo")} /></td>
              <td class="n"><input type="text" inputmode="decimal" class="q" value={r.quantity ?? ''} onchange={(e) => (edits = { ...edits, [i]: { ...edits[i], quantity: parseFloat(e.currentTarget.value.replace(',', '.')) || null } })} aria-label={t("Quantità")} /></td></tr>
          {/each}</tbody>
        </table></div>
      </section>
    {/if}

    <section class="card">
      <div class="card-h"><h2>{t("Movimenti per tipo")}</h2><span class="hint">{t("Puoi cambiare il tipo di un gruppo: vale per tutte le sue righe.")}</span></div>
      <div class="kinds">{#each Object.entries(kindCount) as [k, n]}<span class="tag">{t(KIND_LABEL[k as Kind])} · {n}</span>{/each}</div>
      <div class="groups">
        {#each groups.filter((g) => g.sure || confirmed.has(g.key)) as g (g.key)}
          <div class="grp small">
            <div class="gtxt"><b>{g.label}</b><span class="faint">{g.count} · {money(g.total, 'EUR', 2, true)}</span></div>
            <select value={g.kind} onchange={(e) => setGroupKind(g.key, e.currentTarget.value as Kind)} aria-label={t('Tipo per {x}', { x: g.label })}>{#each KINDS as k}<option value={k}>{t(KIND_LABEL[k])}</option>{/each}</select>
          </div>
        {/each}
      </div>
    </section>

    <div class="actions"><button class="btn" onclick={reset}><Icon name="back" size={15} />{t("Cambia file")}</button><span class="grow"></span>
      {#if toConfirm.length || incomplete.length}<span class="hint">{t("Completa le sezioni evidenziate per proseguire")}</span>{/if}
      <button class="btn primary" disabled={!canContinue || (accSel === 'new' && !accName.trim())} onclick={toTitles}>{t("Continua")}<Icon name="arrow" size={15} /></button></div>
  </div>

{:else if step === 4}
  <div class="stack">
    <p class="lead">{t('Ho cercato ogni titolo confrontando le tue operazioni con i prezzi di borsa di quei giorni. Controlla borsa, ticker e ISIN: puoi correggere tutto, anche prezzi e commissioni delle singole operazioni. Le celle gialle non coincidono con i dati di mercato, ma il tuo valore viene accettato.')}</p>
    <Titles {desk} {rows} onrecognize={recognize} />
    <div class="actions"><button class="btn" onclick={() => (step = 3)}><Icon name="back" size={15} />{t("Movimenti")}</button><span class="grow"></span>
      {#if desk.busy}<span class="hint">{t('Puoi proseguire anche durante la ricerca.')}</span>{/if}
      <button class="btn primary" onclick={() => { step = 5; top(); }}>{t("Continua")}<Icon name="arrow" size={15} /></button></div>
  </div>

{:else if step === 5}
  <div class="stack">
    <section class="card">
      <div class="card-h"><h2>{t("Riepilogo")}</h2><span class="hint">{t('Niente è stato ancora salvato.')}</span></div>
      <div class="sum">
        <div><span>{t('Movimenti da aggiungere')}</span><b class="num">{live.filter((i) => rows[i].kind !== 'ignore').length}</b>
          <em>{Object.entries(kindCount).map(([k, n]) => `${t(KIND_LABEL[k as Kind])} ${n}`).join(' · ')}</em></div>
        <div><span>{t('Già presenti, saltati')}</span><b class="num">{dup.size}</b><em>{pending ? t('{n} non contabilizzati', { n: pending }) : ' '}</em></div>
        <div><span>{t('Titoli collegati')}</span><b class="num">{ready.length}</b><em>{ready.map((r) => r.symbol).slice(0, 6).join(' · ')}{ready.length > 6 ? ' …' : ''}</em></div>
        <div><span>{t('Da collegare dopo')}</span><b class="num" class:warnc={later.length}>{later.length}</b><em>{later.map((r) => r.alias).slice(0, 3).join(' · ')}{later.length > 3 ? ' …' : ''}</em></div>
      </div>
    </section>

    <section class="card">
      <div class="card-h"><h2>{t("Quadratura della liquidità")}</h2></div>
      <div class="card-b recon">
        <div class="rrow"><span>{t('Liquidità calcolata dopo l’importazione')}</span><b class="num">{money(computed, 'EUR', 2)}</b></div>
        {#if info.closing != null}
          <div class="rrow"><span>{t('Saldo finale indicato dalla banca')}{info.to ? ` · ${dateIt(info.to)}` : ''}</span><b class="num">{money(info.closing, 'EUR', 2)}</b></div>
          {#if diff != null && Math.abs(diff) < 0.01}
            <div class="banner ok"><Icon name="check" /><div>{t('I conti tornano al centesimo.')}</div></div>
          {:else if diff != null}
            <div class="banner warn"><Icon name="info" /><div>
              <b>{t('Differenza di {x}.', { x: money(diff, 'EUR', 2, true) })}</b> {t('Di solito è il saldo che il conto aveva prima del periodo esportato, oppure movimenti non presenti nel file.')}
              {#if openDate}<label class="chk"><input type="checkbox" bind:checked={opening} />{t('Aggiungi un saldo iniziale di {x} al {d}', { x: money(diff, 'EUR', 2, true), d: dateIt(openDate) })}</label>{/if}
            </div></div>
          {/if}
        {:else}
          <p class="hint">{t('Il file non riporta un saldo finale: confronta la liquidità calcolata con quella del tuo conto.')}</p>
        {/if}
      </div>
    </section>

    <div class="actions"><button class="btn" onclick={() => (step = desk.rows.length ? 4 : 3)}><Icon name="back" size={15} />{desk.rows.length ? t('Titoli') : t('Movimenti')}</button><span class="grow"></span>
      <button class="btn primary" disabled={busy} onclick={doImport}>{busy ? t('Importo…') : t('Importa {n} movimenti', { n: live.filter((i) => rows[i].kind !== 'ignore').length + (opening && diff ? 1 : 0) })}</button></div>
  </div>

{:else if step === 6 && result}
  <div class="stack">
    <div class="banner ok"><Icon name="check" /><div><b>{t('Importati {n} movimenti.', { n: result.added })}</b> {result.linked ? t('{n} titoli collegati.', { n: result.linked }) + ' ' : ''}{result.duplicates ? t('{n} erano già presenti.', { n: result.duplicates }) + ' ' : ''}{result.skippedPending ? t('{n} non contabilizzati saltati.', { n: result.skippedPending }) : ''}</div></div>
    {#if stillUnlinked.length}
      <section class="card">
        <div class="card-h"><h2>{t("Titoli ancora da collegare")}</h2><span class="hint">{t("Servono per i prezzi: scegli titolo e borsa.")}</span></div>
        <div class="groups">
          {#each stillUnlinked as a (a.alias)}
            <div class="grp"><div class="gtxt"><b>{a.alias}</b><span class="faint">{a.isin || t('ISIN non presente nel file')}{a.exchange ? ` · ${t('borsa')} ${a.exchange}` : ''}</span></div>
              <span></span><button class="btn sm primary" onclick={() => { linkTarget = a; linkOpen = true; }}>{t("Collega")}</button></div>
          {/each}
        </div>
      </section>
    {/if}
    <div class="actions"><button class="btn" onclick={reset}>{t("Importa un altro file")}</button><span class="grow"></span><button class="btn primary" onclick={() => app.go({ name: 'overview' })}>{t("Vai alla panoramica")}<Icon name="arrow" size={15} /></button></div>
  </div>
  <LinkDialog bind:open={linkOpen} alias={linkTarget.alias} isin={linkTarget.isin} exchangeCode={linkTarget.exchange} />
{/if}

<Dialog bind:open={undoOpen} title={t("Annullare l'importazione?")}>
  <p>{t("Elimino i movimenti aggiunti da questa importazione. Puoi reimportare il file in qualsiasi momento.")}</p>
  {#snippet footer()}<button class="btn" onclick={() => (undoOpen = false)}>{t("Indietro")}</button>
    <button class="btn danger" onclick={async () => { await undoImport(app.db!, undoId!); undoOpen = false; await app.reload(); app.toast(t('Importazione annullata.')); }}>{t("Annulla importazione")}</button>{/snippet}
</Dialog>

<style>
  .page { margin-bottom: 18px; } .page p { margin-top: 4px; font-size: 13.5px; }
  .steps { list-style: none; display: flex; gap: 18px; padding: 0; margin: 0 0 20px; flex-wrap: wrap; }
  .steps li { display: flex; gap: 8px; align-items: center; font-size: 13.5px; color: var(--text-3); font-weight: 560; }
  .steps b { width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; font-size: 12px; background: var(--surface-3); color: var(--text-2); }
  .steps li.on { color: var(--text); } .steps li.on b { background: var(--accent); color: var(--on-accent); }
  .steps li.done b { background: var(--gain-soft); color: var(--gain); }
  .drop { display: grid; justify-items: center; gap: 8px; padding: 56px 24px; border: 1.5px dashed var(--line-2); border-radius: var(--r-lg); background: var(--surface); text-align: center; cursor: pointer; transition: border-color 0.15s, background 0.15s; }
  .drop:hover, .drop.over { border-color: var(--accent); background: var(--accent-soft); }
  .drop:focus-within { box-shadow: var(--focus); }
  .ico { width: 54px; height: 54px; border-radius: 14px; background: var(--accent-soft); color: var(--accent-2); display: grid; place-items: center; margin-bottom: 6px; }
  .formats { display: grid; gap: 8px; margin: 18px 0 22px; }
  .formats > div { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; font-size: 12.5px; }
  .stack { display: grid; gap: 16px; }
  .actions { display: flex; gap: 10px; align-items: center; }
  .grow { flex: 1; }
  .clip { max-width: 360px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .stats { display: flex; gap: 12px; flex-wrap: wrap; }
  .stats > div { padding: 12px 16px; border: 1px solid var(--line); border-radius: var(--r); background: var(--surface); min-width: 140px; display: grid; gap: 2px; }
  .stats span { font-size: 12.5px; color: var(--text-2); }
  .stats b { font-size: 22px; font-weight: 650; letter-spacing: -0.02em; }
  .attention { border-color: color-mix(in oklab, var(--warn) 55%, var(--line)); }
  .groups { display: grid; padding: 8px 20px 16px; }
  .grp { display: grid; grid-template-columns: minmax(0, 1fr) 170px auto; gap: 12px; align-items: center; padding: 10px 0; border-bottom: 1px solid var(--line); }
  .grp.small { grid-template-columns: minmax(0, 1fr) 170px; padding: 7px 0; }
  .grp:last-child { border-bottom: 0; }
  .gtxt { display: grid; min-width: 0; }
  .gtxt b { font-weight: 600; text-transform: capitalize; }
  .gtxt span { font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .grp select { min-height: 32px; font-size: 13px; }
  .kinds { display: flex; gap: 6px; flex-wrap: wrap; padding: 12px 20px 0; }
  .q { width: 90px; text-align: right; }
  .lead { margin: 0; font-size: 13.5px; color: var(--text-2); max-width: 78ch; line-height: 1.5; }
  .hdrrow { display: flex; gap: 12px; align-items: center; padding: 12px 18px; }
  .hdrrow label { font-size: 13px; font-weight: 600; white-space: nowrap; }
  .hdrrow input { width: 76px; min-height: 34px; }
  .hdrrow .clip { flex: 1; max-width: none; }
  .summary { padding: 14px 20px; display: grid; gap: 12px; }
  .sline { display: flex; gap: 8px 18px; align-items: center; flex-wrap: wrap; font-size: 13.5px; color: var(--text-2); }
  .sline .file { display: inline-flex; gap: 6px; align-items: center; color: var(--gain); }
  .sline .file b { color: var(--text); font-weight: 650; }
  .link { border: 0; background: none; color: var(--accent); font-weight: 600; font-size: 13px; cursor: pointer; padding: 4px 0; }
  .link:hover { text-decoration: underline; text-underline-offset: 3px; }
  .acc { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
  .acc label { font-size: 13px; font-weight: 600; }
  .acc select, .acc input { min-height: 34px; width: 240px; }
  .sum { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .sum > div { display: grid; gap: 3px; padding: 16px 20px; border-right: 1px solid var(--line); min-width: 0; }
  .sum > div:last-child { border-right: 0; }
  .sum span { font-size: 12.5px; color: var(--text-2); }
  .sum b { font-size: 24px; font-weight: 650; letter-spacing: -0.02em; }
  .sum em { font-style: normal; font-size: 12px; color: var(--text-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-height: 16px; }
  .warnc { color: color-mix(in oklab, var(--warn) 75%, var(--text)); }
  .recon { display: grid; gap: 10px; }
  .rrow { display: flex; justify-content: space-between; gap: 16px; font-size: 14px; padding: 4px 0; border-bottom: 1px solid var(--line); }
  .rrow b { font-weight: 650; }
  .chk { display: flex; gap: 8px; align-items: center; margin-top: 8px; font-size: 13px; font-weight: 560; }
  .chk input { width: auto; min-height: 0; }
  @media (max-width: 820px) { .sum { grid-template-columns: 1fr 1fr; } .sum > div:nth-child(2) { border-right: 0; } .sum > div:nth-child(-n+2) { border-bottom: 1px solid var(--line); } }
</style>
