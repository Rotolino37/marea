<script lang="ts">
  import { tick } from 'svelte';
  import { assistant } from '../../assistant/index.svelte';
  import type { MethodIssue } from '../../assistant/prompt';
  import { t, tk } from '../../i18n/index.svelte';
  import { app } from '../../stores/app.svelte';
  import { NAV_ITEMS } from '../navItems';
  import Icon from '../Icon.svelte';
  import Markdown from '../Markdown.svelte';
  import Facts from './Facts.svelte';

  const ASK: Record<string, string[]> = {
    overview: [tk('Come sta andando il mio portafoglio?'), tk('Quanto rischio sto correndo?'), tk('Quali notizie toccano i miei titoli?')],
    asset: [tk('Si può prevedere il prezzo di domani?'), tk('Come leggo la scheda di un titolo?'), tk('Quali notizie toccano i miei titoli?')],
    movements: [tk('Come correggo il tipo di un movimento?'), tk('Il guadagno non torna: cosa controllo?')],
    instruments: [tk('Come vengono riconosciuti i titoli?'), tk('Un titolo è collegato male: come lo correggo?'), tk('Ci sono dati mancanti?')],
    analysis: [tk('Quanto mi costa il portafoglio ogni anno?'), tk('Quali minusvalenze posso compensare?'), tk('Quanto rischio sto correndo?')],
    plan: [tk('Come funziona il simulatore FIRE?'), tk('Quanto devo versare al mese per un obiettivo?')],
    news: [tk('Quali notizie toccano i miei titoli?'), tk('Come vengono scelte le notizie?')],
    markets: [tk('Quanto vale il consenso degli analisti?'), tk('Come aggiungo un titolo alla watchlist?')],
  };
  const ideas = $derived([...(ASK[app.route.name] || ASK.overview), tk('Come importo un estratto conto?')].slice(0, 4));
  const ISSUE: Record<MethodIssue, string> = {
    scaler: tk('Il codice adatta lo scaler prima della divisione temporale: le statistiche del futuro entrano nell’addestramento.'),
    shuffle: tk('Il codice mescola le righe nella divisione: in una serie storica il test deve venire dopo l’addestramento.'),
    price: tk('Il codice usa il prezzo assoluto: servono rendimenti logaritmici o variazioni percentuali.'),
    baseline: tk('Manca il confronto con la persistenza: senza, l’accuratezza non dice nulla.'),
  };
  const SHARE = { none: tk('nessun dato condiviso'), weights: tk('solo percentuali'), full: tk('dati completi') };
  const where = (r: string) => {
    const [n, sub] = r.split('/');
    const SUB: Record<string, string> = { costs: tk('Costi'), risk: tk('Rischio'), sell: tk('Vendita'), rebalance: tk('Ribilanciamento'), exposure: tk('Esposizione'), dividends: tk('Dividendi') };
    if (n === 'asset') return t('Apri la scheda');
    if (n === 'settings') return t('Impostazioni');
    if (n === 'guide') return t('Guida');
    if (n === 'import') return t('Importa movimenti');
    return sub && SUB[sub] ? t(SUB[sub]) : t(NAV_ITEMS[n as keyof typeof NAV_ITEMS]?.label ?? n);
  };
  const cite = (s: string) => { const seen: string[] = []; return s.replace(/\[n(\d+)\]/g, (_, n) => { if (!seen.includes(n)) seen.push(n); return ` [${seen.indexOf(n) + 1}]`; }); };

  let box: HTMLDivElement | undefined = $state();
  let field: HTMLTextAreaElement | undefined = $state();
  $effect(() => { if (assistant.open) tick().then(() => field?.focus()); });
  const count = $derived(assistant.messages.length);
  $effect(() => { if (count) tick().then(() => { const el = [...(box?.querySelectorAll<HTMLElement>('.me') ?? [])].at(-1); if (box && el) box.scrollTo({ top: el.offsetTop - 12 }); }); });
  function key(e: KeyboardEvent) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); assistant.ask(assistant.draft); } }
</script>

{#if assistant.open}
  <div class="panel noprint" role="dialog" aria-label={t('Assistente')} tabindex="-1" onkeydown={(e) => { if (e.key === 'Escape') assistant.open = false; }}>
    <header>
      <h2>{t('Assistente')}</h2>
      <button class="who" onclick={() => app.open('settings/assistant')}>{assistant.connected ? `${assistant.model} · ${t(SHARE[assistant.share])}` : t('Guida e dati locali')}</button>
      <span class="grow"></span>
      {#if assistant.messages.length}<button class="icon-btn" onclick={() => assistant.clear()} aria-label={t('Nuova conversazione')} title={t('Nuova conversazione')}><Icon name="reset" size={16} /></button>{/if}
      <button class="icon-btn" onclick={() => (assistant.open = false)} aria-label={t('Chiudi')}><Icon name="x" size={18} /></button>
    </header>

    <div class="log" bind:this={box} aria-live="polite">
      {#if !assistant.messages.length}
        <ul class="ideas">{#each ideas as i}<li><button onclick={() => assistant.ask(t(i))}>{t(i)}<Icon name="chev" size={16} /></button></li>{/each}</ul>
      {/if}
      {#each assistant.messages as m (m.id)}
        {#if m.role === 'user'}<p class="me">{m.text}</p>
        {:else}
          <article class:err={m.error}>
            {#if m.title}<h3>{m.title}</h3>{/if}
            {#if m.text}<Markdown text={cite(m.text)} />{/if}
            <Facts block={m.block} news={m.news} />
            {#each m.issues || [] as i}<p class="issue"><Icon name="alert" size={16} />{t(ISSUE[i])}</p>{/each}
            {#if m.actions?.length || m.related?.length}
              <div class="next">
                {#each m.actions || [] as a}<button class="btn sm" onclick={() => app.open(a)}>{where(a)}</button>{/each}
                {#each m.related || [] as r (r.id)}<button class="rel" onclick={() => assistant.article(r.id)}>{r.title}</button>{/each}
              </div>
            {/if}
          </article>
        {/if}
      {/each}
      {#if assistant.busy && !assistant.messages.at(-1)?.text}<p class="wait">{assistant.phase === 'thinking' ? t('In attesa del modello') : t('Leggo i dati')}</p>{/if}
    </div>

    <form onsubmit={(e) => { e.preventDefault(); assistant.ask(assistant.draft); }}>
      <textarea bind:this={field} bind:value={assistant.draft} onkeydown={key} rows="1" placeholder={t('Scrivi una domanda')} aria-label={t('Domanda')}></textarea>
      {#if assistant.busy && assistant.phase === 'thinking'}<button type="button" class="send" onclick={() => assistant.stop()} aria-label={t('Interrompi')}><Icon name="stop" size={14} /></button>
      {:else}<button class="send" disabled={!assistant.draft.trim() || assistant.busy} aria-label={t('Invia')}><Icon name="up" size={18} /></button>{/if}
    </form>
  </div>
{/if}

<style>
  .panel { position: fixed; right: 24px; top: 64px; z-index: 60; width: min(432px, calc(100vw - 32px)); height: min(720px, calc(100dvh - 88px)); display: grid; grid-template-rows: auto minmax(0, 1fr) auto; background: var(--surface); border: 1px solid var(--line-2); border-radius: 14px; box-shadow: var(--shadow); outline: none; animation: rise 0.2s var(--ease); }
  header { display: flex; align-items: center; gap: 8px; padding: 8px 8px 8px 16px; border-bottom: 1px solid var(--line); min-width: 0; }
  .who { border: 0; background: none; padding: 4px 0; font-size: 13px; color: var(--text-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
  .who:hover { color: var(--text); text-decoration: underline; text-underline-offset: 3px; }
  .grow { flex: 1; }
  .log { position: relative; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 16px; overscroll-behavior: contain; }
  .ideas { list-style: none; margin: auto 0 0; padding: 0; }
  .ideas button { width: 100%; display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 44px; padding: 8px 0; border: 0; border-bottom: 1px solid var(--line); background: none; text-align: left; color: var(--text); }
  .ideas li:last-child button { border-bottom: 0; }
  .ideas button:hover { color: var(--accent-2); }
  .ideas :global(svg) { color: var(--text-3); }
  .me { align-self: flex-end; max-width: 85%; background: var(--surface-2); border-radius: var(--r); padding: 8px 12px; overflow-wrap: anywhere; }
  article { display: grid; gap: 12px; min-width: 0; }
  article.err { color: var(--loss); }
  .issue { display: flex; gap: 8px; align-items: flex-start; font-size: 13px; background: var(--warn-soft); color: var(--warn); border-radius: var(--r-sm); padding: 8px 10px; }
  .issue :global(svg) { margin-top: 2px; }
  .next { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: center; }
  .rel { border: 0; background: none; padding: 4px 0; font-size: 13px; color: var(--text-2); text-decoration: underline; text-decoration-color: var(--line-2); text-underline-offset: 3px; text-align: left; }
  .rel:hover { color: var(--text); text-decoration-color: currentColor; }
  .wait { font-size: 13px; color: var(--text-3); }
  form { display: flex; gap: 8px; align-items: flex-end; padding: 12px; border-top: 1px solid var(--line); }
  textarea { flex: 1; resize: none; field-sizing: content; min-height: 40px; max-height: 160px; line-height: 22px; }
  .send { flex: none; width: 40px; height: 40px; display: grid; place-items: center; border: 0; border-radius: var(--r-sm); background: var(--accent); color: var(--on-accent); }
  .send:disabled { background: var(--surface-3); color: var(--text-3); }
  @media screen and (max-width: 760px) {
      .panel { inset: 0; width: auto; height: auto; border: 0; border-radius: 0; padding: env(safe-area-inset-top) 0 env(safe-area-inset-bottom); z-index: 85; }
  }
</style>
