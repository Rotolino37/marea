<script lang="ts">
  import { t, tk } from '../i18n/index.svelte';
  import { tick } from 'svelte';
  import { app, TOUR_VERSION } from '../stores/app.svelte';
  import Logo from '../ui/Logo.svelte';

  interface Step { target?: string; route?: 'overview' | 'import' | 'instruments'; title: string; text: string }
  const STEPS: Step[] = [
    { title: tk('Benvenuto in Marea'), text: tk('Marea tiene insieme i tuoi investimenti: importi l’estratto conto, colleghi ogni titolo alla sua borsa e vedi quanto hai versato, quanto vale e quanto hai guadagnato. Tutto resta sul tuo computer.') },
    { target: 'nav-import', title: tk('Parti dall’estratto conto'), text: tk('Trascina l’Excel o il CSV della tua banca. Puoi caricare ogni volta l’estratto completo: i movimenti già presenti vengono saltati. Se un movimento è ambiguo, te lo chiedo invece di indovinare.') },
    { target: 'nav-instruments', title: tk('Collega ogni titolo alla sua borsa'), text: tk('Indica dove hai comprato ciascun titolo (Milano, Xetra, Londra…). Prezzi e grafici arrivano da quella borsa, con Yahoo Finance come riserva.') },
    { target: 'chart', route: 'overview', title: tk('Valore e versato, a colpo d’occhio'), text: tk('La curva piena è quanto vale il portafoglio, quella tratteggiata quanto hai versato. La fascia verde fra le due è il guadagno, rossa se sei in perdita. Passa sopra per i valori di ogni giorno.') },
    { target: 'positions', route: 'overview', title: tk('Ogni titolo ha la sua scheda'), text: tk('Clicca una riga: trovi il grafico a linea o a candele, il tuo prezzo medio, gli acquisti segnati sul grafico e i rendimenti per periodo.') },
    { target: 'session', title: tk('Borsa aperta o chiusa'), text: tk('Qui vedi lo stato della seduta secondo gli orari e i festivi della borsa dei tuoi titoli. I prezzi si aggiornano da soli ogni 20 secondi.') },
    { target: 'settings', title: tk('I dati restano tuoi'), text: tk('Nessun account e nessun cloud. Nelle impostazioni scegli l’aliquota fiscale, salvi una copia del database e puoi rivedere questo tutorial quando vuoi.') },
  ];

  let i = $state(0);
  let rect = $state<DOMRect | null>(null);
  let vw = $state(window.innerWidth), vh = $state(window.innerHeight);
  const step = $derived(STEPS[i]);

  async function measure() {
    const s = STEPS[i];
    if (s.route && app.route.name !== s.route) { app.go({ name: s.route }); await tick(); await new Promise((r) => setTimeout(r, 120)); }
    const el = s.target ? document.querySelector<HTMLElement>(`[data-tour="${s.target}"]`) : null;
    if (el) { el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); await new Promise((r) => setTimeout(r, 260)); rect = el.getBoundingClientRect(); }
    else rect = null;
  }
  $effect(() => { void i; measure(); });
  $effect(() => {
    const on = () => { vw = window.innerWidth; vh = window.innerHeight; measure(); };
    window.addEventListener('resize', on);
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') finish(); if (e.key === 'ArrowRight') next(); if (e.key === 'ArrowLeft' && i > 0) i--; };
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('resize', on); window.removeEventListener('keydown', key); };
  });

  const W = 360, PAD = 8, GAP = 14;
  const pos = $derived.by(() => {
    if (!rect) return { left: (vw - 440) / 2, top: Math.max(40, vh / 2 - 190), center: true };
    const h = 230;
    if (rect.right + GAP + W < vw - 16) return { left: rect.right + GAP, top: Math.min(Math.max(16, rect.top), vh - h - 16), center: false };
    if (rect.bottom + GAP + h < vh - 16) return { left: Math.min(Math.max(16, rect.left), vw - W - 16), top: rect.bottom + GAP, center: false };
    if (rect.top - GAP - h > 16) return { left: Math.min(Math.max(16, rect.left), vw - W - 16), top: rect.top - GAP - h, center: false };
    return { left: Math.max(16, rect.left - W - GAP), top: Math.min(Math.max(16, rect.top), vh - h - 16), center: false };
  });

  function next() { if (i < STEPS.length - 1) i++; else finish(); }
  async function finish() {
    app.tourOpen = false;
    await app.saveSetting('tour_version', String(TOUR_VERSION));
  }
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="tour-t">
  {#if rect}
    <div class="spot" style="left:{rect.left - PAD}px;top:{rect.top - PAD}px;width:{rect.width + PAD * 2}px;height:{rect.height + PAD * 2}px"></div>
  {:else}
    <div class="dim"></div>
  {/if}
  {#key i}
  <div class="card" class:center={pos.center} style="left:{pos.left}px;top:{pos.top}px">
    {#if i === 0}<div class="logo"><Logo size={52} /></div>{/if}
    <p class="count">{t('{a} di {b}', { a: i + 1, b: STEPS.length })}</p>
    <h2 id="tour-t">{t(step.title)}</h2>
    <p class="text">{t(step.text)}</p>
    <div class="dots" aria-hidden="true">{#each STEPS as _, k}<i class:on={k === i}></i>{/each}</div>
    <div class="acts">
      <button class="btn ghost" onclick={finish}>{i === STEPS.length - 1 ? t('Chiudi') : t('Salta il tutorial')}</button>
      <span class="grow"></span>
      {#if i > 0}<button class="btn" onclick={() => i--}>{t("Indietro")}</button>{/if}
      <button class="btn primary" onclick={next}>{i === 0 ? t('Fammi vedere') : i === STEPS.length - 1 ? t('Inizia a usare Marea') : t('Avanti')}</button>
    </div>
  </div>
  {/key}
</div>

<style>
  .layer { position: fixed; inset: 0; z-index: 70; }
  .dim { position: absolute; inset: 0; background: oklch(14% 0.03 252 / 0.62); backdrop-filter: blur(2px); animation: fade 0.3s ease; }
  .spot { position: absolute; border-radius: 12px; box-shadow: 0 0 0 9999px oklch(14% 0.03 252 / 0.62), 0 0 0 2px var(--accent); transition: all 0.45s var(--ease); pointer-events: none; }
  .card { position: absolute; width: 360px; background: var(--surface); border: 1px solid var(--line-2); border-radius: var(--r-lg); padding: 20px; box-shadow: var(--shadow); animation: rise 0.35s var(--ease); display: grid; gap: 8px; }
  .card.center { width: 440px; padding: 28px; }
  .logo { margin-bottom: 8px; }
  .count { font-size: 12px; color: var(--text-3); font-weight: 600; }
  h2 { font-size: 18px; }
  .card.center h2 { font-size: 22px; }
  .text { color: var(--text-2); font-size: 14px; line-height: 1.55; }
  .dots { display: flex; gap: 5px; margin: 6px 0 4px; }
  .dots i { width: 6px; height: 6px; border-radius: 99px; background: var(--line-2); transition: width 0.3s var(--ease), background 0.3s; }
  .dots i.on { width: 18px; background: var(--accent); }
  .acts { display: flex; gap: 8px; align-items: center; margin-top: 4px; }
  .grow { flex: 1; }
  .acts .ghost { padding-left: 4px; color: var(--text-3); }
</style>
