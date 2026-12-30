<script lang="ts">
  import { currentRisk, forecastFor } from '../assistant/facts';
  import { assistant } from '../assistant/index.svelte';
  import { t } from '../i18n/index.svelte';
  import { app } from '../stores/app.svelte';
  import { dateIt, num, pct } from '../core/format';
  import Icon from './Icon.svelte';

  const k = $derived(currentRisk());
  const name = (key: string) => app.result.positions.find((p) => p.symbol === key)?.name || key;
  const short = (key: string) => key.replace(/\.[A-Z]+$/, '');
  const P = (v: number, d = 1, s = false) => pct(v * 100, d, s);
  let sel = $state('');
  const pos = $derived(app.result.positions.find((p) => p.symbol === sel) ?? app.result.positions.find((p) => p.symbol) ?? null);
  const tests = $derived(pos ? ([1, 5, 21] as const).map((h) => ({ h, f: forecastFor(pos, h) })) : []);
  const span = $derived(Math.max(0.01, ...tests.flatMap(({ f }) => (f ? [Math.abs(f.bandLow), f.bandHigh] : []))));
  const max = $derived(k ? Math.max(...k.contributions.flatMap((c) => [c.share, c.weight])) : 1);
  const label = (h: number) => (h === 1 ? t('Un giorno') : h === 5 ? t('Una settimana') : t('Un mese'));
</script>

{#if !k}<div class="card none">{t('Servono almeno 60 giorni di prezzi per misurare il rischio.')}</div>
{:else}
  <div class="grid">
    <section class="card">
      <div class="card-h"><h2>{t('Portafoglio')}</h2><span class="hint num">{t('Pesi di oggi, {n} giorni di borsa', { n: k.overlapDays })}</span></div>
      <dl class="card-b">
        <div><dt>{t('Volatilità annua')}</dt><dd class="num">{P(k.risk.volatility)}</dd></div>
        <div><dt>{t('Volatilità attuale')}</dt><dd class="num">{P(k.risk.volNow)}</dd></div>
        <div><dt>{t('Perdita massima')}{#if k.risk.from}<span>{dateIt(k.risk.from)} – {dateIt(k.risk.to)}</span>{/if}</dt><dd class="num down">{P(k.risk.maxDrawdown)}</dd></div>
        <div><dt>{t('Distanza dal massimo')}</dt><dd class="num">{P(k.risk.drawdown)}</dd></div>
        <div><dt>{t('Giornata negativa su 20')}</dt><dd class="num down">{P(k.risk.var95)}</dd></div>
        <div><dt>{t('Beneficio di diversificazione')}</dt><dd class="num">{P(k.diversification, 0)}</dd></div>
      </dl>
    </section>
    <section class="card">
      <div class="card-h"><h2>{t('Peso e quota di rischio')}</h2><span class="keys"><i></i>{t('Peso')}<i class="r"></i>{t('Rischio')}</span></div>
      <ul class="card-b bars">
        {#each k.contributions as c (c.key)}
          <li><b title={name(c.key)}>{short(c.key)}</b><div><i style:width="{(c.weight / max) * 100}%"></i><i class="r" style:width="{(Math.max(0, c.share) / max) * 100}%"></i></div><span class="num">{P(c.weight, 0)}</span><span class="num" class:hot={c.share > c.weight * 1.15}>{P(c.share, 0)}</span></li>
        {/each}
      </ul>
    </section>
    {#if k.correlation.length}
      <section class="card">
        <div class="card-h"><h2>{t('Correlazione')}</h2></div>
        <table class="tbl"><tbody>{#each k.correlation.slice(0, 8) as c}<tr><td>{short(c.a)} · {short(c.b)}</td><td class="cb"><i style:width="{Math.max(0, c.value) * 100}%"></i></td><td class="n num">{num(c.value, 2)}</td></tr>{/each}</tbody></table>
      </section>
    {/if}
    <section class="card">
      <div class="card-h"><h2>{t('Oscillazione probabile')}</h2>
        <select aria-label={t('Titolo')} value={pos?.symbol ?? ''} onchange={(e) => (sel = e.currentTarget.value)}>{#each app.result.positions.filter((p) => p.symbol) as p}<option value={p.symbol}>{p.name}</option>{/each}</select></div>
      <div class="card-b">
        {#each tests as { h, f }}{#if f}
          <div class="band"><span>{label(h)}</span><div><i style:left="{50 + (f.bandLow / span) * 50}%" style:right="{50 - (f.bandHigh / span) * 50}%"></i><b></b></div><span class="num">{P(f.bandLow, 1, true)}</span><span class="num">{P(f.bandHigh, 1, true)}</span></div>
        {/if}{/each}
        {#if tests[0]?.f}{@const f = tests[0].f}
          <p class="verdict">{f.verdict === 'signal' ? t('La direzione mostra un segnale statistico: {x} di errore in meno rispetto al prezzo di ieri.', { x: P(f.skill, 1) }) : f.verdict === 'none' ? t('Direzione non prevedibile: nessun vantaggio sul prezzo di ieri in {n} giorni di prova.', { n: f.tested }) : t('Storico troppo breve per la prova di previsione.')}
            <button onclick={() => assistant.article('forecast').then(() => (assistant.open = true))}>{t('Metodo')}<Icon name="chev" size={14} /></button></p>
        {/if}
      </div>
    </section>
  </div>
{/if}

<style>
  .none { padding: 32px; color: var(--text-2); }
  .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; align-items: start; }
  dl { margin: 0; padding-top: 8px; }
  dl > div { display: flex; justify-content: space-between; gap: 16px; padding: 10px 0; border-bottom: 1px solid var(--line); }
  dl > div:last-child { border-bottom: 0; }
  dt { color: var(--text-2); } dt span { display: block; font-size: 12.5px; color: var(--text-3); }
  dd { margin: 0; font-weight: 500; }
  .keys { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--text-3); }
  .keys i { width: 10px; height: 10px; border-radius: 2px; background: var(--line-2); } .keys i.r { background: var(--accent); margin-left: 8px; }
  .bars { list-style: none; margin: 0; display: grid; gap: 12px; }
  .bars li { display: grid; grid-template-columns: 72px minmax(0, 1fr) 40px 40px; gap: 12px; align-items: center; font-size: 13px; }
  .bars b { font-weight: 500; overflow: hidden; text-overflow: ellipsis; }
  .bars div { display: grid; gap: 2px; } .bars i { height: 7px; border-radius: 2px; background: var(--line-2); min-width: 1px; } .bars i.r { background: var(--accent); }
  .bars span { text-align: right; color: var(--text-3); } .bars span:last-child { color: var(--text); font-weight: 500; } .bars .hot { color: var(--warn); }
  .cb { width: 40%; } .cb i { display: block; height: 6px; border-radius: 2px; background: var(--accent); }
  select { max-width: 280px; min-height: 32px; font-size: 13px; }
  .band { display: grid; grid-template-columns: 104px minmax(0, 1fr) 60px 60px; gap: 12px; align-items: center; padding: 8px 0; font-size: 13px; }
  .band > span { color: var(--text-2); } .band .num { text-align: right; }
  .band div { position: relative; height: 12px; background: var(--surface-2); border-radius: 2px; }
  .band i { position: absolute; top: 0; bottom: 0; background: var(--accent); opacity: 0.75; border-radius: 2px; } .band b { position: absolute; left: 50%; top: -2px; bottom: -2px; width: 1px; background: var(--text); }
  .verdict { margin-top: 12px; font-size: 13px; color: var(--text-2); }
  .verdict button { display: inline-flex; align-items: center; border: 0; background: none; padding: 0; color: var(--accent-2); }
  @media (max-width: 1100px) { .grid { grid-template-columns: minmax(0, 1fr); } }
</style>
