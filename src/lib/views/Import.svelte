<script lang="ts">
  import { mtable } from '../ui/mtable';
  import Suggestions from '../ui/Suggestions.svelte';
  import { t, tk } from '../i18n/index.svelte';
  import { app } from '../stores/app.svelte';
  import { buildRows, groupRows, type BuildResult } from '../core/build';
  import { autoMap, detectFormat, detectHeader, FIELDS, headersOf, isComplete, signatureOf, type BankFormat, type FieldKey, type Mapping } from '../core/detect';
  import { dateIt, money, qty } from '../core/format';
  import { readGrid, UnsupportedFileError } from '../core/grid';
  import type { Grid } from '../core/parse';
  import { KINDS, KIND_LABEL, type Kind } from '../core/types';
  import { ensureAccount, findDuplicates, importRows, undoImport } from '../data/repo';
  import Dialog from '../ui/Dialog.svelte';
  import Icon from '../ui/Icon.svelte';
  import LinkDialog from '../ui/LinkDialog.svelte';

  type Step = 1 | 2 | 3 | 4;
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
  let sig = $state('');
  let rules = $state<Record<string, Kind>>({});
  let accSel = $state<string>(app.accounts[0] ? String(app.accounts[0].id) : 'new');
  let accName = $state('');
  let built = $state<BuildResult | null>(null);
  let dup = $state<Set<number>>(new Set());
  let confirmed = $state<Set<string>>(new Set());
  let edits = $state<Record<number, { alias?: string; quantity?: number | null }>>({});
  let result = $state<{ added: number; duplicates: number; skippedPending: number; aliases: { alias: string; isin: string | null; exchange: string | null }[] } | null>(null);
  let linkOpen = $state(false);
  let linkTarget = $state<{ alias: string; isin: string | null; exchange: string | null }>({ alias: '', isin: null, exchange: null });
  let undoId = $state<number | null>(null);
  let undoOpen = $state(false);

  const complete = $derived(isComplete(map));
  const preview = $derived(complete ? buildRows(grid, hdr, headers, map, rules) : null);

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
      if (fromProfile && complete) await toReview(); else step = 2;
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
      try { const m = JSON.parse(prof.mapping); if (m && Object.keys(m).length) { map = m; fromProfile = true; } } catch { /* */ }
      try { rules = JSON.parse(prof.rules || '{}') || {}; } catch { /* */ }
    }
  }

  const accountId = () => (accSel === 'new' ? null : +accSel);

  async function toReview() {
    built = buildRows(grid, hdr, headers, map, rules);
    const id = accountId();
    dup = id ? await findDuplicates(app.db!, id, built.rows) : new Set();
    confirmed = new Set(); edits = {};
    step = 3;
    document.getElementById('main')?.scrollTo({ top: 0 });
  }

  function rebuild() {
    built = buildRows(grid, hdr, headers, map, rules);
  }

  const rows = $derived.by(() => (built ? built.rows.map((r, i) => (edits[i] ? { ...r, ...edits[i], sure: r.sure || !!(edits[i].alias && edits[i].quantity) } : r)) : []));
  const newIdx = $derived(rows.map((_, i) => i).filter((i) => !dup.has(i)));
  const newRows = $derived(newIdx.map((i) => rows[i]));
  const groups = $derived(groupRows(newRows.filter((r) => !r.pending)));
  const pending = $derived(newRows.filter((r) => r.pending).length);
  const toConfirm = $derived(groups.filter((g) => !g.sure && !confirmed.has(g.key)));
  const incomplete = $derived(newIdx.filter((i) => { const r = rows[i]; return !r.pending && (r.kind === 'buy' || r.kind === 'sell') && !(r.quantity && r.alias); }));
  const canImport = $derived(newRows.some((r) => !r.pending && r.kind !== 'ignore') && !toConfirm.length && !incomplete.length);
  const kindCount = $derived(newRows.filter((r) => !r.pending).reduce<Record<string, number>>((a, r) => ((a[r.kind] = (a[r.kind] || 0) + 1), a), {}));

  function setGroupKind(key: string, k: Kind) {
    rules = { ...rules, [key]: k };
    confirmed = new Set([...confirmed, key]);
    rebuild();
  }

  async function doImport() {
    busy = true;
    try {
      const id = accountId() ?? (await ensureAccount(app.db!, accName || format?.name || t('Conto principale')));
      const r = await importRows(app.db!, {
        accountId: id, filename: fileName, format: format?.id || null,
        rows: newIdx.map((i) => rows[i]),
        profile: { signature: sig, mapping: map, rules, name: format?.name || fileName },
      });
      await app.reload();
      const linked = new Set(app.aliases.filter((a) => a.instrument_id).map((a) => a.alias));
      const seen = new Set<string>();
      const aliases = newRows.filter((x) => x.alias && (x.kind === 'buy' || x.kind === 'sell') && !linked.has(x.alias) && !seen.has(x.alias) && seen.add(x.alias))
        .map((x) => ({ alias: x.alias!, isin: x.isin, exchange: x.exchange }));
      result = { ...r, aliases };
      step = 4;
      app.refreshMarket(false, true);
    } catch (e) { app.toast(t('Importazione non riuscita: {e}', { e: (e as Error).message }), 'bad'); }
    finally { busy = false; }
  }

  function reset() { step = 1; built = null; result = null; grid = []; fileName = ''; }
  const stillUnlinked = $derived(result ? result.aliases.filter((a) => !app.aliases.find((x) => x.alias === a.alias && x.instrument_id)) : []);
  const fieldCols = (k: FieldKey) => (map[k] == null ? '' : String(map[k]));
  const STEPS = [tk('File'), tk('Colonne'), tk('Verifica'), tk('Titoli')];
</script>

<header class="page">
  <div><h1>{t("Importa movimenti")}</h1><p class="muted">{t("Excel o CSV di qualsiasi banca o broker. I movimenti già presenti vengono riconosciuti e saltati.")}</p></div>
</header>

<ol class="steps">
  {#each STEPS as s, i}<li class:on={step === i + 1} class:done={step > i + 1}><b>{#if step > i + 1}<Icon name="check" size={13} />{:else}{i + 1}{/if}</b>{t(s)}</li>{/each}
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
    {#if fromProfile}<div class="banner ok"><Icon name="check" /><div>{t("Hai già importato questo formato: uso le colonne della volta scorsa.")}</div></div>
    {:else if format}<div class="banner ok"><Icon name="check" /><div><b>{t('Formato {x} riconosciuto.', { x: format.name })}</b> {t("Controlla le colonne e prosegui.")} {format.note ? t(format.note) : ''}</div></div>
    {:else}<div class="banner"><Icon name="info" /><div>{t("Formato non riconosciuto: ho associato le colonne per nome. Controlla i campi segnati con l'asterisco.")}</div></div>{/if}

    <section class="card"><div class="card-b">
      <div class="grid">
        <div class="field">
          <label for="acc">{t("Conto in cui importare")}</label>
          <select id="acc" bind:value={accSel}>
            {#each app.accounts as a}<option value={String(a.id)}>{a.name}</option>{/each}
            <option value="new">{t("Nuovo conto…")}</option>
          </select>
          {#if accSel === 'new'}<input type="text" bind:value={accName} placeholder={t("Nome del conto (es. Fineco)")} aria-label={t("Nome del nuovo conto")} />{/if}
        </div>
        <div class="field"><label for="hdr">{t("Riga delle intestazioni")}</label><input id="hdr" type="number" min="1" value={hdr + 1} onchange={(e) => { hdr = Math.max(0, (+e.currentTarget.value || 1) - 1); applyHeader(); }} /><span class="hint">{t('Riga {n} del file', { n: hdr + 1 })}</span></div>
        {#each FIELDS as f}
          <div class="field">
            <label for="m-{f.key}">{t(f.label)}{#if f.required}<span class="req" aria-hidden="true"> *</span>{/if}</label>
            <select id="m-{f.key}" value={fieldCols(f.key)} onchange={(e) => { map = { ...map, [f.key]: e.currentTarget.value === '' ? null : +e.currentTarget.value }; fromProfile = false; }}>
              <option value="">{t("Non presente")}</option>
              {#each headers as h, i}<option value={String(i)}>{h || t('(colonna {n})', { n: i + 1 })}</option>{/each}
            </select>
            {#if f.hint}<span class="hint">{t(f.hint)}</span>{/if}
          </div>
        {/each}
      </div>
    </div></section>

    {#if preview}
      <section class="card">
        <div class="card-h"><h2>{t("Anteprima")}</h2><span class="hint">{t('{n} righe lette', { n: preview.rows.length })}{preview.skipped ? ', ' + t('{n} saltate (senza data o importo)', { n: preview.skipped }) : ''}</span></div>
        <div class="tbl-wrap"><table class="tbl" use:mtable>
          <thead><tr><th>{t("Data")}</th><th>{t("Descrizione")}</th><th>{t("Titolo")}</th><th class="n">{t("Quantità")}</th><th class="n">{t("Importo")}</th><th>{t("Tipo")}</th></tr></thead>
          <tbody>{#each preview.rows.slice(-8).reverse() as r}
            <tr><td class="num">{dateIt(r.date)}</td><td class="clip">{r.description}</td><td>{r.alias || ''}</td><td class="n num">{r.quantity ? qty(r.quantity) : ''}</td><td class="n num">{money(r.amount, r.currency, 2, true)}</td><td><span class="tag {r.sure ? '' : 'warn'}">{t(KIND_LABEL[r.kind])}{r.sure ? '' : '?'}</span></td></tr>
          {/each}</tbody>
        </table></div>
      </section>
    {:else}
      <div class="banner bad"><Icon name="alert" /><div>{t("Servono almeno la data, una descrizione e l'importo (oppure entrate e uscite, oppure quantità e prezzo).")}</div></div>
    {/if}

    <div class="actions"><button class="btn" onclick={reset}><Icon name="back" size={15} />{t("Cambia file")}</button><span class="grow"></span>
      <button class="btn primary" disabled={!preview || !preview.rows.length || (accSel === 'new' && !accName.trim())} onclick={toReview}>{t("Continua")}<Icon name="arrow" size={15} /></button></div>
  </div>

{:else if step === 3 && built}
  <div class="stack">
    <div class="stats">
      <div><span>{t("Righe nel file")}</span><b class="num">{rows.length}</b></div>
      <div><span>{t("Nuove")}</span><b class="num up">{newRows.length - pending}</b></div>
      <div><span>{t("Già presenti")}</span><b class="num">{dup.size}</b></div>
      {#if pending}<div><span>{t("Non contabilizzate")}</span><b class="num">{pending}</b></div>{/if}
      {#if built.skipped}<div><span>{t("Senza data o importo")}</span><b class="num">{built.skipped}</b></div>{/if}
    </div>
    {#if dup.size}<div class="banner ok"><Icon name="check" /><div>{t('{n} movimenti sono già nel database e non verranno aggiunti di nuovo.', { n: dup.size })}</div></div>{/if}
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
      <div class="card-h"><h2>{t("Riepilogo per tipo")}</h2><span class="hint">{t("Puoi cambiare il tipo di un gruppo: vale per tutte le sue righe.")}</span></div>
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

    <div class="actions"><button class="btn" onclick={() => (step = 2)}><Icon name="back" size={15} />{t("Colonne")}</button><span class="grow"></span>
      {#if toConfirm.length || incomplete.length}<span class="hint">{t("Completa le sezioni evidenziate per importare")}</span>{/if}
      <button class="btn primary" disabled={!canImport || busy} onclick={doImport}>{busy ? t('Importo…') : t('Importa {n} movimenti', { n: newRows.length - pending })}</button></div>
  </div>

{:else if step === 4 && result}
  <div class="stack">
    <div class="banner ok"><Icon name="check" /><div><b>{t('Importati {n} movimenti.', { n: result.added })}</b> {result.duplicates ? t('{n} erano già presenti.', { n: result.duplicates }) + ' ' : ''}{result.skippedPending ? t('{n} non contabilizzati saltati.', { n: result.skippedPending }) : ''}</div></div>
    {#if stillUnlinked.length}
      <Suggestions auto />
      <section class="card">
        <div class="card-h"><h2>{t("Collega i nuovi titoli")}</h2><span class="hint">{t("Per ognuno scegli la borsa dove l'hai comprato: serve per i prezzi.")}</span></div>
        <div class="groups">
          {#each stillUnlinked as a (a.alias)}
            <div class="grp"><div class="gtxt"><b>{a.alias}</b><span class="faint">{a.isin || t('ISIN non presente nel file')}{a.exchange ? ` · ${t('borsa')} ${a.exchange}` : ''}</span></div>
              <button class="btn sm primary" onclick={() => { linkTarget = a; linkOpen = true; }}>{t("Collega")}</button></div>
          {/each}
        </div>
      </section>
    {:else}
      <div class="banner"><Icon name="info" /><div>{t("Tutti i titoli sono collegati a una borsa.")}</div></div>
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
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 14px 18px; }
  .req { color: var(--loss); }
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
</style>
