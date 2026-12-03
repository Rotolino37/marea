<script lang="ts">
  import { app } from '../stores/app.svelte';
  import { markets } from '../stores/markets.svelte';
  import { t } from '../i18n/index.svelte';
  import { isTauri } from '../data/db';
  import Icon from '../ui/Icon.svelte';

  type A = { symbol: string; op: 'above' | 'below'; price: number };
  const on = $derived(app.settings.alerts_on === '1');
  const list = $derived.by<A[]>(() => { try { return JSON.parse(app.settings.alerts || '[]'); } catch { return []; } });
  // titoli in portafoglio e della watchlist
  const symbols = $derived([...new Set([...app.result.positions.map((p) => p.symbol).filter((s): s is string => !!s), ...markets.watchlist.map((w) => w.symbol)])]);
  let sym = $state('');
  let op = $state<'above' | 'below'>('below');
  let price = $state<number | null>(null);
  $effect(() => { if (!sym && symbols.length) sym = symbols[0]; });
  $effect(() => { const p = app.quotes[sym]?.price ?? markets.quotes[sym]?.price; if (sym && price == null && p) price = Math.round(p * 100) / 100; });

  async function enable(v: boolean) {
    if (v && isTauri()) {
      const n = await import('@tauri-apps/plugin-notification');
      if (!(await n.isPermissionGranted()) && (await n.requestPermission()) !== 'granted') { app.toast(t('Windows non ha concesso il permesso per le notifiche.'), 'bad'); return; }
    }
    await app.saveSetting('alerts_on', v ? '1' : '0');
  }
  const save = (l: A[]) => app.saveSetting('alerts', JSON.stringify(l));
  function add() { if (!sym || !price) return; save([...list, { symbol: sym, op, price: +price }]); price = null; }
</script>

<section>
  <h3>{t('Avvisi')}</h3>
  <label class="check"><input type="checkbox" checked={on} disabled={!isTauri()} onchange={(e) => enable(e.currentTarget.checked)} />
    <span><b>{t('Notifiche di Windows')}</b><span class="hint">{t('Mentre Marea è aperta: soglie di prezzo, forte variazione del giorno e promemoria del versamento. Al massimo una volta al giorno ciascuno.')}</span></span></label>
  {#if on}
    <div class="row3">
      <div class="field"><label for="am">{t('Variazione del giorno oltre')}</label><span class="in"><input id="am" type="number" min="0" step="0.5" value={app.settings.alert_move || ''} placeholder="2" onchange={(e) => app.saveSetting('alert_move', e.currentTarget.value)} /><i>%</i></span></div>
      <div class="field"><label for="ap">{t('Promemoria versamento, giorno del mese')}</label><input id="ap" type="number" min="0" max="28" value={app.settings.alert_pac_day || ''} placeholder="—" onchange={(e) => app.saveSetting('alert_pac_day', e.currentTarget.value)} /></div>
    </div>
    <div class="field"><span class="label">{t('Soglie di prezzo')}</span>
      {#each list as a, i}
        <div class="al"><b>{a.symbol}</b><span>{a.op === 'above' ? t('sopra') : t('sotto')} <span class="num">{a.price}</span></span>
          <button class="icon-btn" aria-label={t('Rimuovi')} onclick={() => save(list.filter((_, k) => k !== i))}><Icon name="x" size={14} /></button></div>
      {/each}
      <div class="add">
        <select bind:value={sym} aria-label={t('Titolo')}>{#each symbols as s}<option value={s}>{s}</option>{/each}</select>
        <select bind:value={op} aria-label={t('Condizione')}><option value="below">{t('sotto')}</option><option value="above">{t('sopra')}</option></select>
        <input type="number" step="0.01" min="0" bind:value={price} aria-label={t('Prezzo')} />
        <button class="btn" onclick={add} disabled={!sym || !price}>{t('Aggiungi')}</button>
      </div>
    </div>
  {/if}
</section>

<style>
  section { display: grid; gap: 10px; padding-bottom: 16px; border-bottom: 1px solid var(--line); }
  h3 { font-size: 13px; color: var(--text-2); }
  .check { display: flex; gap: 10px; align-items: flex-start; }
  .check input { margin-top: 3px; width: 16px; height: 16px; accent-color: var(--accent); }
  .check span { display: grid; gap: 2px; }
  .check b { font-weight: 580; }
  .row3 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; align-items: end; }
  .in { display: flex; align-items: center; border: 1px solid var(--line-2); border-radius: var(--r-sm); background: var(--surface); min-height: 36px; }
  .in input { border: 0; background: transparent; width: 100%; min-width: 0; outline: none; }
  .in i { font-style: normal; color: var(--text-3); padding: 0 10px; font-size: 13px; }
  .al { display: grid; grid-template-columns: 120px 1fr auto; gap: 10px; align-items: center; font-size: 13.5px; padding: 4px 0; border-bottom: 1px solid var(--line); }
  .add { display: grid; grid-template-columns: 1fr 100px 110px auto; gap: 8px; }
</style>
