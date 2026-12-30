<script lang="ts">
  import { t, tk } from '../i18n/index.svelte';
  import { tick } from 'svelte';
  import { app } from '../stores/app.svelte';

  interface Step { target?: string; route?: 'overview' | 'import' | 'instruments'; title: string; text: string }
  const STEPS: Step[] = [
    { target: 'dropzone', route: 'import', title: tk('Estratto conto'), text: tk('Trascina il file della banca. Puoi caricare sempre l’estratto completo: i movimenti già presenti vengono saltati.') },
    { target: 'instruments', route: 'instruments', title: tk('Titoli'), text: tk('Ogni titolo viene riconosciuto da ISIN, nome, prezzi e borsa. Se correggi un dato, la ricerca riparte subito.') },
    { target: 'chart', route: 'overview', title: tk('Valore e versato'), text: tk('Linea piena: quanto vale. Tratteggio: quanto hai versato. La distanza fra le due è il guadagno.') },
    { target: 'positions', route: 'overview', title: tk('Posizioni'), text: tk('Una riga apre la scheda del titolo, con i tuoi acquisti sul grafico.') },
    { target: 'search', title: tk('Ricerca e comandi'), text: tk('Ctrl+K apre titoli, sezioni e voci della guida.') },
    { target: 'assistant', title: tk('Assistente'), text: tk('Risponde sulla guida e sui tuoi dati. Con una chiave API risponde anche a domande libere.') },
    { target: 'settings', title: tk('Impostazioni'), text: tk('Aliquota, copie dei dati, modello AI, notizie, sicurezza.') },
  ];

  let i = $state(0);
  let rect = $state<{ left: number; top: number; width: number; height: number } | null>(null);
  let vw = $state(window.innerWidth), vh = $state(window.innerHeight);
  let cardH = $state(230);
  let ready = $state(false);
  const step = $derived(STEPS[i]);
  const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

  let token = 0;
  async function measure(scroll = true) {
    const my = ++token;
    const s = STEPS[i];
    if (s.route && app.route.name !== s.route) { app.go({ name: s.route }); await tick(); await frame(); await frame(); }
    if (my !== token) return;
    const el = s.target ? [...document.querySelectorAll<HTMLElement>(`[data-tour="${s.target}"]`)].find((x) => x.getClientRects().length) ?? null : null;
    if (!el) { rect = null; ready = true; return; }
    if (scroll) {
      const r0 = el.getBoundingClientRect();
      if (r0.top < 12 || r0.bottom > window.innerHeight - 12) { el.scrollIntoView({ block: r0.height > window.innerHeight * 0.6 ? 'start' : 'center', behavior: 'instant' as ScrollBehavior }); await frame(); }
    }
    if (my !== token) return;
    const r = el.getBoundingClientRect();
    rect = { left: r.left, top: r.top, width: r.width, height: Math.min(r.height, window.innerHeight - r.top - 12) };
    ready = true;
  }
  $effect(() => { void i; measure(); });
  $effect(() => {
    let raf = 0;
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { vw = window.innerWidth; vh = window.innerHeight; measure(false); }); };
    window.addEventListener('resize', on);
    window.addEventListener('scroll', on, true);
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') finish(); if (e.key === 'ArrowRight') next(); if (e.key === 'ArrowLeft') prev(); };
    window.addEventListener('keydown', key);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', on); window.removeEventListener('scroll', on, true); window.removeEventListener('keydown', key); };
  });

  const W = 360, WC = 440, PAD = 8, GAP = 14;
  const spot = $derived(rect ? { left: rect.left - PAD, top: rect.top - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2, r: 12 }
    : { left: vw / 2, top: vh / 2, width: 0, height: 0, r: 0 });
  const pos = $derived.by(() => {
    const h = cardH;
    if (!rect) return { left: (vw - WC) / 2, top: Math.max(24, (vh - h) / 2), w: WC, center: true };
    const clampTop = (y: number) => Math.min(Math.max(16, y), vh - h - 16);
    const clampLeft = (x: number) => Math.min(Math.max(16, x), vw - W - 16);
    if (rect.left + rect.width + GAP + W < vw - 16) return { left: rect.left + rect.width + GAP, top: clampTop(rect.top), w: W, center: false };
    if (rect.top + rect.height + GAP + h < vh - 16) return { left: clampLeft(rect.left), top: rect.top + rect.height + GAP, w: W, center: false };
    if (rect.top - GAP - h > 16) return { left: clampLeft(rect.left), top: rect.top - GAP - h, w: W, center: false };
    return { left: clampLeft(rect.left - W - GAP), top: clampTop(rect.top), w: W, center: false };
  });

  function next() { if (i < STEPS.length - 1) i++; else finish(); }
  function prev() { if (i > 0) i--; }
  async function finish() {
    token++;
    app.tourOpen = false;
    if (app.route.name !== 'overview') app.go({ name: 'overview' });
    document.getElementById('main')?.scrollTo({ top: 0 });
    await app.saveSetting('tour_version', '1');
  }
</script>

<div class="layer" role="dialog" aria-modal="true" aria-labelledby="tour-t">
  <div class="spot" class:ring={!!rect} style="left:{spot.left}px;top:{spot.top}px;width:{spot.width}px;height:{spot.height}px;border-radius:{spot.r}px"></div>
  <div class="card" class:center={pos.center} class:ready style="left:{pos.left}px;top:{pos.top}px;width:{pos.w}px" bind:clientHeight={cardH}>
    {#key i}
      <div class="body">
        <p class="count">{t('{a} di {b}', { a: i + 1, b: STEPS.length })}</p>
        <h2 id="tour-t">{t(step.title)}</h2>
        <p class="text">{t(step.text)}</p>
      </div>
    {/key}
    <div class="acts">
      {#if i < STEPS.length - 1}<button class="btn ghost" onclick={finish}>{t('Salta')}</button>{/if}
      <span class="grow"></span>
      {#if i > 0}<button class="btn" onclick={prev}>{t("Indietro")}</button>{/if}
      <button class="btn primary" onclick={next}>{i === STEPS.length - 1 ? t('Fine') : t('Avanti')}</button>
    </div>
  </div>
</div>

<style>
  .layer { position: fixed; inset: 0; z-index: 70; animation: fade 0.3s ease; }
  .spot { position: absolute; pointer-events: none; box-shadow: 0 0 0 9999px oklch(14% 0.02 230 / 0.6);
    transition: left 0.3s var(--ease), top 0.3s var(--ease), width 0.3s var(--ease), height 0.3s var(--ease), border-radius 0.3s var(--ease), outline-color 0.3s; outline: 2px solid transparent; outline-offset: 0; }
  .spot.ring { outline-color: var(--accent); }
  .card { position: absolute; background: var(--surface); border: 1px solid var(--line-2); border-radius: var(--r-lg); padding: 20px; box-shadow: var(--shadow); display: grid; gap: 8px;
    opacity: 0; transition: left 0.3s var(--ease), top 0.3s var(--ease), width 0.3s var(--ease), padding 0.3s var(--ease), opacity 0.25s; }
  .card.ready { opacity: 1; }
  .card.center { padding: 28px; }
  .body { display: grid; gap: 8px; animation: swap 0.3s var(--ease); }
  @keyframes swap { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
  .count { font-size: 13px; color: var(--text-3); }
  h2 { font-size: 17px; line-height: 24px; }
  .text { color: var(--text-2);  }
  .acts { display: flex; gap: 8px; align-items: center; margin-top: 4px; }
  .grow { flex: 1; }
  .acts .ghost { padding-left: 4px; color: var(--text-3); }
  @media (prefers-reduced-motion: reduce) { .spot, .card { transition: opacity 0.2s; } .body { animation: none; } }
</style>
