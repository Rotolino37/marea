<script lang="ts">
  import { mtable } from '../ui/mtable';
  import Suggestions from '../ui/Suggestions.svelte';
  import { terOf } from '../core/costs';
  const kindLabel = (ty: string) => (/azion|equity|stock/i.test(ty) ? t('Azione') : /etf/i.test(ty) ? 'ETF' : ty);
  import { t, tk } from '../i18n/index.svelte';
  import { app } from '../stores/app.svelte';
  import { dateTimeIt, money, qty } from '../core/format';
  import { exchangeOfSymbol } from '../core/markets';
  import { setTer, unlinkAlias, updateInstrument } from '../data/repo';
  import Icon from '../ui/Icon.svelte';
  import ManualTrade from '../ui/ManualTrade.svelte';
  let manualOpen = $state(false);
  import LinkDialog from '../ui/LinkDialog.svelte';

  const stats = $derived.by(() => {
    const m = new Map<string, { n: number; qty: number; isin: string | null }>();
    for (const t of app.tx) {
      if (!t.alias || (t.kind !== 'buy' && t.kind !== 'sell')) continue;
      const a = m.get(t.alias) || { n: 0, qty: 0, isin: t.isin };
      a.n++; a.qty += t.kind === 'buy' ? t.quantity || 0 : -(t.quantity || 0);
      m.set(t.alias, a);
    }
    return m;
  });
  const rows = $derived(app.aliases.filter((a) => stats.has(a.alias))
    .map((a) => ({ ...a, s: stats.get(a.alias)!, inst: app.instruments.find((i) => i.id === a.instrument_id) || null }))
    .sort((a, b) => Number(Math.abs(b.s.qty) > 1e-6) - Number(Math.abs(a.s.qty) > 1e-6) || Number(!!a.inst) - Number(!!b.inst) || a.alias.localeCompare(b.alias)));
  const used = $derived(app.instruments.filter((i) => rows.some((r) => r.inst?.id === i.id)));
  const toLink = $derived(rows.filter((r) => !r.inst && Math.abs(r.s.qty) > 1e-6).length);

  let linkOpen = $state(false);
  let target = $state<{ alias: string; isin: string | null }>({ alias: '', isin: null });
  const SRC: Record<string, [string, string]> = { borsaitaliana: ['up', 'Borsa Italiana'], yahoo: ['up', 'Yahoo Finance'], cache: ['warn', tk('Ultimo salvato')], demo: ['acc', tk('Simulato')], manual: ['acc', tk('Manuale')] };

  async function setManual(id: number, v: string) {
    const n = v.trim() === '' ? null : parseFloat(v.replace(',', '.'));
    await updateInstrument(app.db!, id, { manual_price: n, manual_ts: n == null ? null : new Date().toISOString() });
    await app.reload();
    app.toast(n == null ? t('Prezzo manuale rimosso.') : t('Prezzo manuale salvato.'));
  }
</script>

<header class="page">
  <div><h1>{t("Strumenti")}</h1><p class="muted">{t("Ogni titolo del tuo estratto conto va collegato al simbolo della borsa dove l'hai comprato: da lì arrivano prezzi e grafici.")}</p></div>
  <button class="btn primary" onclick={() => (manualOpen = true)}><Icon name="plus" size={15} />{t('Aggiungi operazione')}</button>
</header>
<ManualTrade bind:open={manualOpen} />

<div class="stack">
  {#if toLink}<div class="banner warn"><Icon name="alert" /><div><b>{toLink === 1 ? t('Un titolo in portafoglio non è collegato.') : t('{n} titoli in portafoglio non sono collegati.', { n: toLink })}</b> {t("Finché non lo colleghi, vale l'ultimo prezzo di acquisto.")}</div></div>{/if}

  <Suggestions />

  <section class="card" data-tour="instruments">
    <div class="card-h"><h2>{t("Titoli nei movimenti")}</h2></div>
    {#if !rows.length}
      <div class="card-b muted">{t("Nessun acquisto o vendita importato.")} <a href="#/import">{t("Importa un estratto conto")}</a></div>
    {:else}
      <div class="tbl-wrap"><table class="tbl" use:mtable>
        <thead><tr><th>{t("Nome nell'estratto conto")}</th><th class="n">{t("Operazioni")}</th><th class="n">{t("Quantità")}</th><th>{t("Collegato a")}</th><th class="n" title={t("Costo annuo del fondo, dal KID")}>{t("TER %")}</th><th><span class="sr">{t("Azioni")}</span></th></tr></thead>
        <tbody>
          {#each rows as r (r.alias)}
            {@const ex = r.inst ? exchangeOfSymbol(r.inst.symbol) : null}
            <tr>
              <td><b class="nm">{r.alias}</b>{#if r.s.isin}<span class="sub num">{r.s.isin}</span>{/if}</td>
              <td class="n num">{r.s.n}</td>
              <td class="n num">{Math.abs(r.s.qty) < 1e-6 ? '0' : qty(r.s.qty)}</td>
              <td>
                {#if r.inst}<span class="num nm">{r.inst.symbol}</span>{#if r.inst.type}<span class="kind">{kindLabel(r.inst.type)}</span>{/if}<span class="sub">{r.inst.name || ''}{ex ? ` · ${t(ex.name)}` : ''}</span>
                {:else if Math.abs(r.s.qty) < 1e-6}<span class="tag">{t("Posizione chiusa")}</span>
                {:else}<span class="tag warn">{t("Da collegare")}</span>{/if}
              </td>
              <td class="n">{#if r.inst}<input class="ter" type="number" min="0" max="5" step="0.01" aria-label={t('TER di {x}', { x: r.alias })}
                  value={r.inst.ter ?? ''} placeholder={terOf(r.inst) != null ? String(terOf(r.inst)) : '–'}
                  onchange={async (e) => { const v = e.currentTarget.value.trim(); await setTer(app.db!, r.inst!.id, v === '' ? null : +v.replace(',', '.')); await app.reload(); }} />{/if}</td>
              <td class="n">
                <button class="btn sm" onclick={() => { target = { alias: r.alias, isin: r.s.isin }; linkOpen = true; }}>{r.inst ? t('Cambia') : t('Collega')}</button>
                {#if r.inst}<button class="icon-btn" title={t("Scollega")} aria-label={t('Scollega {x}', { x: r.alias })} onclick={async () => { await unlinkAlias(app.db!, r.alias); await app.reload(); }}><Icon name="x" size={15} /></button>{/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table></div>
    {/if}
  </section>

  {#if used.length}
    <section class="card">
      <div class="card-h"><h2>{t("Prezzi")}</h2><button class="btn sm" onclick={() => app.refreshMarket(true)}><Icon name="refresh" size={14} />{t("Aggiorna ora")}</button></div>
      <div class="tbl-wrap"><table class="tbl" use:mtable>
        <thead><tr><th>{t("Simbolo")}</th><th>{t("Borsa")}</th><th class="n">{t("Ultimo prezzo")}</th><th>{t("Fonte")}</th><th class="n">{t("Prezzo manuale")}</th></tr></thead>
        <tbody>
          {#each used as i (i.id)}
            {@const q = app.quotes[i.symbol]}
            <tr>
              <td><a class="num nm" href="#/asset/i{i.id}">{i.symbol}</a><span class="sub">{i.name || ''}</span></td>
              <td>{exchangeOfSymbol(i.symbol) ? t(exchangeOfSymbol(i.symbol)!.name) : q?.exchange || '–'}</td>
              <td class="n num">{q?.price != null ? money(q.price, q.currency || 'EUR') : '–'}<span class="sub">{q?.time ? dateTimeIt(q.time) : ''}</span></td>
              <td>{#if q}<span class="tag {SRC[q.source]?.[0] || ''}">{t(SRC[q.source]?.[1] || q.source)}</span>{#if q.error}<span class="sub err" title={q.error}>{q.error}</span>{/if}{:else}<span class="faint">–</span>{/if}</td>
              <td class="n"><input type="text" inputmode="decimal" class="num man" value={i.manual_price ?? ''} placeholder={t("Nessuno")} aria-label={t('Prezzo manuale per {x}', { x: i.symbol })} onchange={(e) => setManual(i.id, e.currentTarget.value)} /></td>
            </tr>
          {/each}
        </tbody>
      </table></div>
      <p class="hint foot">{t("Il prezzo manuale si usa solo quando nessuna fonte risponde. Per i titoli di Milano il prezzo arriva da Borsa Italiana (con l'ISIN) e, se non risponde, da Yahoo Finance.")}</p>
    </section>
  {/if}
</div>

<LinkDialog bind:open={linkOpen} alias={target.alias} isin={target.isin} exchangeCode={app.tx.find((t) => t.alias === target.alias && t.exchange)?.exchange ?? null} />

<style>
  .ter { width: 76px; text-align: right; min-height: 30px; }
  .kind { margin-left: 8px; font-size: 11px; font-weight: 600; padding: 1px 7px; border-radius: 99px; background: var(--surface-2); border: 1px solid var(--line); color: var(--text-2); vertical-align: 1px; }
  .page { margin-bottom: 20px; display: flex; gap: 16px; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; } .page p { margin-top: 4px; font-size: 13.5px; max-width: 80ch; }
  .stack { display: grid; gap: 18px; }
  .nm { font-weight: 600; }
  a.nm { color: inherit; }
  .man { width: 110px; text-align: right; min-height: 32px; }
  .err { max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .foot { padding: 0 20px 16px; }
</style>
