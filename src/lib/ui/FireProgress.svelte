<script lang="ts">
  import { app } from '../stores/app.svelte';
  import { t } from '../i18n/index.svelte';
  import type { PortfolioResult } from '../core/engine';
  import { simulateFire } from '../core/plan';
  import { money, num } from '../core/format';

  let { result: r }: { result: PortfolioResult } = $props();
  const cur = $derived(app.displayCurrency);
  function avgMonthly() {
    const s = r.series; if (s.length < 2) return 0;
    const end = s[s.length - 1], from = end.t - 365 * 864e5;
    const st = s.find((x) => x.t >= from) || s[0];
    return Math.max(0, (end.invested - st.invested) / Math.max(1, (end.t - st.t) / (30.44 * 864e5)));
  }
  // usa i parametri salvati in Pianifica; compare solo dopo averla aperta almeno una volta
  const f = $derived.by(() => {
    let p: Record<string, unknown>;
    try { p = JSON.parse(app.settings.plan || ''); } catch { return null; }
    const age = +(p.age as number), targetAge = +(p.targetAge as number);
    if (!age || !targetAge) return null;
    const returns = (p.returns as [number, number, number]) || [5, 7, 9];
    const s = simulateFire({
      age, start: (p.start as number) ?? r.value, startCost: r.invested, monthly: (p.monthly as number) ?? avgMonthly(), monthlyGrowth: +(p.growth as number) || 0,
      spend: +(p.spend as number) || 2000, targetAge, income: (p.income as never) || [], oneOff: (p.oneOff as never) || [], returns,
      inflation: +(p.inflation as number) || 2, tax: app.taxRate, withdrawal: +(p.withdrawal as number) || 4, horizon: +(p.horizon as number) || 95,
    }, returns[1]);
    const need = s.rows.find((x) => x.age === targetAge)?.needed ?? s.rows[0].needed;
    return { pct: Math.min(100, (r.value / need) * 100), need, targetAge, fireAge: s.fireAge };
  });
</script>

{#if f}
  <a class="card fire" href="#/plan">
    <div class="txt">
      <span class="label">{t('Verso la libertà finanziaria')}</span>
      <span><b class="num">{num(f.pct, 1)}%</b> {t('del capitale necessario a {n} anni ({x})', { n: f.targetAge, x: money(app.disp(f.need), cur, 0) })}</span>
    </div>
    <div class="bar" role="progressbar" aria-valuenow={Math.round(f.pct)} aria-valuemin="0" aria-valuemax="100"><i style="width:{f.pct}%"></i></div>
    <span class="faint small">{f.fireAge != null ? t('Scenario medio: libertà finanziaria a {n} anni', { n: f.fireAge }) : t('Scenario medio: non raggiunta')}</span>
  </a>
{/if}

<style>
  .fire { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(160px, 1fr) auto; gap: 18px; align-items: center; padding: 14px 20px; text-decoration: none; color: inherit; }
  .fire:hover { border-color: var(--line-2); }
  .txt { display: grid; gap: 2px; font-size: 13.5px; }
  .txt b { font-size: 16px; }
  .bar { height: 8px; border-radius: 99px; background: var(--surface-3, var(--surface-2)); overflow: hidden; }
  .bar i { display: block; height: 100%; background: linear-gradient(90deg, var(--accent), var(--gain-line)); border-radius: 99px; transition: width 0.8s var(--ease); }
  .small { font-size: 12.5px; text-align: right; }
  @media (max-width: 900px) { .fire { grid-template-columns: 1fr; } .small { text-align: left; } }
</style>
