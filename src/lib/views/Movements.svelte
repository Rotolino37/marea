<script lang="ts">
  import { mtable } from '../ui/mtable';
  import { t } from '../i18n/index.svelte';
  import { app } from '../stores/app.svelte';
  import { dateIt, money, qty, tone } from '../core/format';
  import { norm } from '../core/parse';
  import { KINDS, KIND_LABEL, type Kind, type Tx } from '../core/types';
  import { deleteTx, updateTx } from '../data/repo';
  import Dialog from '../ui/Dialog.svelte';
  import Icon from '../ui/Icon.svelte';
  import ManualTrade from '../ui/ManualTrade.svelte';
  let manualOpen = $state(false);

  let q = $state('');
  let kind = $state<'' | Kind>('');
  let limit = $state(150);
  let del = $state<Tx | null>(null);
  let delOpen = $state(false);

  const all = $derived(app.tx.filter((x) => app.account === 'all' || x.account_id === app.account));
  const list = $derived.by(() => {
    const n = norm(q);
    return all.filter((x) => (!kind || x.kind === kind) && (!n || norm(`${x.description} ${x.full_desc || ''} ${x.alias || ''} ${x.isin || ''}`).includes(n)))
      .slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.ord - a.ord));
  });
  const sum = $derived(list.reduce((s, x) => s + x.amount, 0));
  const accName = $derived(Object.fromEntries(app.accounts.map((a) => [a.id, a.name])));

  async function setKind(tx: Tx, k: Kind) {
    if ((k === 'buy' || k === 'sell') && !(tx.quantity && tx.alias)) app.toast(t('Per acquisti e vendite servono titolo e quantità: questo movimento resta fuori dalle posizioni.'));
    await updateTx(app.db!, tx.id, { kind: k });
    await app.reload();
  }
  async function confirmDelete() {
    if (!del) return;
    await deleteTx(app.db!, del.id);
    delOpen = false; del = null;
    await app.reload();
    app.toast(t('Movimento eliminato.'));
  }
</script>

<header class="page"><div><h1>{t("Movimenti")}</h1><p class="muted">{t('{n} movimenti nel database. Se un tipo è sbagliato correggilo qui: i calcoli si aggiornano subito.', { n: all.length })}</p></div>
  <button class="btn" onclick={() => (manualOpen = true)}><Icon name="plus" size={15} />{t('Aggiungi operazione')}</button></header>
<ManualTrade bind:open={manualOpen} />

{#if !all.length}
  <div class="card empty"><p class="muted">{t("Nessun movimento.")} <a href="#/import">{t("Importa un estratto conto")}</a></p></div>
{:else}
  <section class="card">
    <div class="filters">
      <label class="sr" for="mq">{t("Cerca")}</label>
      <input id="mq" type="search" placeholder={t("Cerca per descrizione, titolo o ISIN")} bind:value={q} oninput={() => (limit = 150)} />
      <label class="sr" for="mk">{t("Tipo")}</label>
      <select id="mk" bind:value={kind}><option value="">{t("Tutti i tipi")}</option>{#each KINDS as k}<option value={k}>{t(KIND_LABEL[k])}</option>{/each}</select>
      <span class="grow"></span>
      <span class="hint num">{t('{n} righe · somma {s}', { n: list.length, s: money(sum, 'EUR', 2, true) })}</span>
    </div>
    <div class="tbl-wrap"><table class="tbl" use:mtable>
      <thead><tr><th>{t("Data")}</th><th>{t("Tipo")}</th><th>{t("Descrizione")}</th>{#if app.accounts.length > 1}<th>{t("Conto")}</th>{/if}<th class="n">{t("Importo")}</th><th class="n">{t("Quantità")}</th><th><span class="sr">{t("Azioni")}</span></th></tr></thead>
      <tbody>
        {#each list.slice(0, limit) as tx (tx.id)}
          <tr>
            <td class="num nowrap">{dateIt(tx.date)}</td>
            <td><select class="kind" value={tx.kind} onchange={(e) => setKind(tx, e.currentTarget.value as Kind)} aria-label={t('Tipo del movimento del {d}', { d: dateIt(tx.date) })}>{#each KINDS as k}<option value={k}>{t(KIND_LABEL[k])}</option>{/each}</select></td>
            <td class="desc"><span class="clip" title={tx.full_desc || tx.description}>{tx.description}</span>{#if tx.alias && (tx.kind === 'buy' || tx.kind === 'sell')}<span class="sub">{tx.alias}</span>{:else if tx.full_desc}<span class="sub clip">{tx.full_desc}</span>{/if}</td>
            {#if app.accounts.length > 1}<td class="muted">{accName[tx.account_id]}</td>{/if}
            <td class="n num {tone(tx.amount)}">{money(tx.amount, tx.currency, 2, true)}</td>
            <td class="n num">{tx.quantity ? qty(tx.quantity) : ''}</td>
            <td class="n"><button class="icon-btn" onclick={() => { del = tx; delOpen = true; }} aria-label={t('Elimina il movimento del {d}', { d: dateIt(tx.date) })}><Icon name="trash" size={16} /></button></td>
          </tr>
        {:else}
          <tr><td colspan="7" class="muted center">{t("Nessun movimento corrisponde ai filtri.")}</td></tr>
        {/each}
      </tbody>
    </table></div>
    {#if list.length > limit}<div class="more"><button class="btn" onclick={() => (limit += 300)}>{t('Mostra altri {n}', { n: Math.min(300, list.length - limit) })}</button></div>{/if}
  </section>
{/if}

<Dialog bind:open={delOpen} title={t("Eliminare il movimento?")}>
  {#if del}<p>{dateIt(del.date)} · {del.description} · <b class="num">{money(del.amount, del.currency, 2, true)}</b></p>
  <p class="hint">{t("Se reimporti un file che lo contiene, il movimento tornerà.")}</p>{/if}
  {#snippet footer()}<button class="btn" onclick={() => (delOpen = false)}>{t("Annulla")}</button><button class="btn danger" onclick={confirmDelete}>{t("Elimina")}</button>{/snippet}
</Dialog>

<style>
  .page { margin-bottom: 20px; display: flex; gap: 16px; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; } .page p { margin-top: 4px; font-size: 13.5px; }
  .filters { display: flex; gap: 10px; padding: 14px 16px; border-bottom: 1px solid var(--line); flex-wrap: wrap; align-items: center; }
  .filters input { width: 320px; }
  .grow { flex: 1; }
  .kind { min-height: 30px; font-size: 12.5px; padding: 0 6px; }
  .desc { max-width: 460px; }
  .clip { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 460px; }
  .nowrap { white-space: nowrap; }
  .more { padding: 14px 16px; border-top: 1px solid var(--line); }
  .center { text-align: center; padding: 32px; }
  .empty { padding: 40px; text-align: center; }
</style>
