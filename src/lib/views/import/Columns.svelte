<script lang="ts">
  import { t, tk } from '../../i18n/index.svelte';
  import { FIELDS, type FieldKey, type Mapping } from '../../core/detect';
  import { dateIt } from '../../core/format';
  import type { Grid } from '../../core/parse';
  import Icon from '../../ui/Icon.svelte';

  let { grid, hdr, headers, map = $bindable(), onchange }: { grid: Grid; hdr: number; headers: string[]; map: Mapping; onchange?: () => void } = $props();

  const GROUPS: { title: string; hint: string; keys: FieldKey[]; extra?: FieldKey[] }[] = [
    { title: tk('Quando'), hint: tk('La data dell’operazione è obbligatoria.'), keys: ['date', 'valuedate'], extra: ['time'] },
    { title: tk('Quanto'), hint: tk('Un importo con segno, oppure due colonne per entrate e uscite.'), keys: ['amount', 'credit', 'debit'], extra: ['currency'] },
    { title: tk('Cosa'), hint: tk('La descrizione serve a riconoscere il tipo di movimento.'), keys: ['description', 'fulldesc'], extra: ['side', 'category', 'status', 'reference'] },
    { title: tk('Titolo'), hint: tk('Se il file li ha, ISIN e quantità rendono il riconoscimento immediato.'), keys: ['security', 'isin', 'quantity', 'price'], extra: ['ticker', 'exchange'] },
    { title: tk('Costi'), hint: tk('Commissioni e imposte, se la banca le separa dall’importo.'), keys: ['fee', 'tax'] },
  ];
  const def = (k: FieldKey) => FIELDS.find((f) => f.key === k)!;
  let open = $state<Record<string, boolean>>({});

  const sampleRow = $derived(grid.slice(hdr + 1).find((r) => r.filter((c) => c != null && c !== '').length >= 2) || []);
  function sample(k: FieldKey): string {
    const i = map[k];
    if (i == null) return '';
    const v = sampleRow[i];
    if (v == null || v === '') return t('vuota nella prima riga');
    if (v instanceof Date) return dateIt(v.toISOString().slice(0, 10));
    return String(v).slice(0, 60);
  }
  const amountOk = $derived(map.amount != null || map.credit != null || map.debit != null || (map.quantity != null && map.price != null));
  const missing = (k: FieldKey) => (k === 'date' && map.date == null) || (k === 'description' && map.description == null && map.security == null && map.side == null)
    || ((k === 'amount' || k === 'credit' || k === 'debit') && !amountOk);
  function set(k: FieldKey, v: string) { map = { ...map, [k]: v === '' ? null : +v }; onchange?.(); }
</script>

<div class="groups">
  {#each GROUPS as g (g.title)}
    <section class="card grp">
      <div class="gh"><h3>{t(g.title)}</h3><p class="hint">{t(g.hint)}</p></div>
      {#snippet row(k: FieldKey)}
        {@const f = def(k)}
        <div class="fr" class:miss={missing(k)}>
          <label for="m-{k}">{t(f.label)}{#if f.required}<span class="req" aria-hidden="true"> *</span>{/if}</label>
          <select id="m-{k}" value={map[k] == null ? '' : String(map[k])} onchange={(e) => set(k, e.currentTarget.value)}>
            <option value="">{t('Non presente')}</option>
            {#each headers as h, i}<option value={String(i)}>{h || t('(colonna {n})', { n: i + 1 })}</option>{/each}
          </select>
          {#if map[k] != null}<span class="smp" title={sample(k)}><Icon name="arrow" size={12} />{sample(k)}</span>{/if}
        </div>
      {/snippet}
      {#each g.keys as k}{@render row(k)}{/each}
      {#if g.extra}
        {#if open[g.title] || g.extra.some((k) => map[k] != null)}
          {#each g.extra as k}{@render row(k)}{/each}
        {:else}
          <button class="more" onclick={() => (open = { ...open, [g.title]: true })}><Icon name="plus" size={13} />{t('Altri campi')}</button>
        {/if}
      {/if}
    </section>
  {/each}
</div>

<style>
  .groups { columns: 3 320px; column-gap: 14px; }
  .grp { padding: 16px 18px; display: grid; gap: 4px; align-content: start; break-inside: avoid; margin-bottom: 14px; }
  .gh { margin-bottom: 6px; }
  .gh h3 { font-size: 14px; font-weight: 650; margin: 0; }
  .gh p { margin: 2px 0 0; }
  .fr { display: grid; grid-template-columns: 124px minmax(0, 1fr); column-gap: 12px; row-gap: 3px; align-items: center; padding: 5px 0; }
  .fr label { font-size: 13px; color: var(--text-2); font-weight: 560; }
  .fr select { min-height: 34px; font-size: 13.5px; }
  .smp { grid-column: 2; font-size: 12px; color: var(--text-3); display: flex; gap: 5px; align-items: center; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .fr.miss select { border-color: color-mix(in oklab, var(--loss) 60%, var(--line-2)); }
  .fr.miss label { color: var(--loss); }
  .req { color: var(--loss); }
  .more { justify-self: start; border: 0; background: none; color: var(--accent); font-size: 12.5px; font-weight: 560; display: inline-flex; gap: 4px; align-items: center; padding: 6px 0; cursor: pointer; }
</style>
