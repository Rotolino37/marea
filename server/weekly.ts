export interface SnapPos { symbol: string | null; name: string; qty: number; avg: number; price: number; value: number; currency: string | null }
export interface Snapshot { at: string; lang?: string; value: number; invested: number; cash: number; gain: number; gainPct: number; mwr: number | null; positions: SnapPos[] }
export interface Bars { closes: [string, number][]; currency: string | null }
export type Fetch = (symbol: string) => Promise<Bars | null>;

export interface WeekLine { name: string; symbol: string | null; value: number; weight: number; week: number | null; weekPct: number | null; gainPct: number }
export interface Week { from: string; to: string; value: number; prevValue: number; change: number; changePct: number; invested: number; gain: number; gainPct: number; cash: number; mwr: number | null; lines: WeekLine[]; live: boolean; snapshotAt: string }

const iso = (d: Date) => d.toISOString().slice(0, 10);
const at = (c: [string, number][], d: string) => { let v: number | null = null; for (const [x, y] of c) { if (x <= d) v = y; else break; } return v; };

export function parseYahooChart(j: unknown): Bars | null {
  const r = (j as any)?.chart?.result?.[0];
  if (!r) return null;
  const ts: number[] = r.timestamp || [], c: (number | null)[] = r.indicators?.quote?.[0]?.close || [];
  const off = (r.meta?.gmtoffset || 0) * 1000;
  const closes: [string, number][] = [];
  ts.forEach((t, i) => { if (c[i] != null) closes.push([new Date(t * 1000 + off).toISOString().slice(0, 10), c[i]!]); });
  return closes.length ? { closes, currency: r.meta?.currency ?? null } : null;
}

export async function computeWeek(s: Snapshot, fetch: Fetch, now = new Date()): Promise<Week> {
  const to = iso(now), from = iso(new Date(now.getTime() - 7 * 864e5));
  const fx = new Map<string, Bars | null>();
  const fxAt = async (cur: string | null, d: string): Promise<number | null> => {
    if (!cur || cur === 'EUR') return 1;
    const pence = cur === 'GBp' || cur === 'GBX';
    const sym = `EUR${pence ? 'GBP' : cur}=X`;
    if (!fx.has(sym)) fx.set(sym, await fetch(sym).catch(() => null));
    const b = fx.get(sym);
    const r = b ? at(b.closes, d) : null;
    return r ? 1 / (r * (pence ? 100 : 1)) : null;
  };
  let live = true, value = 0, prev = 0;
  const lines: WeekLine[] = [];
  for (const p of s.positions) {
    let now1: number | null = null, then: number | null = null;
    if (p.symbol) {
      const b = await fetch(p.symbol).catch(() => null);
      if (b) {
        const a = at(b.closes, to), z = at(b.closes, from);
        const fa = await fxAt(b.currency, to), fz = await fxAt(b.currency, from);
        if (a != null && fa != null) now1 = a * fa;
        if (z != null && fz != null) then = z * fz;
      }
    }
    if (now1 == null) live = false;
    const v = now1 != null ? p.qty * now1 : p.value;
    const pv = then != null ? p.qty * then : null;
    value += v; prev += pv ?? v;
    lines.push({ name: p.name, symbol: p.symbol, value: v, weight: 0, week: pv != null ? v - pv : null, weekPct: pv ? ((v - pv) / pv) * 100 : null, gainPct: p.avg ? ((v / p.qty - p.avg) / p.avg) * 100 : 0 });
  }
  const total = value + s.cash;
  for (const l of lines) l.weight = total ? (l.value / total) * 100 : 0;
  lines.sort((a, b) => b.value - a.value);
  const gain = total - s.invested;
  const change = value - prev;
  return { from, to, value: total, prevValue: prev + s.cash, change, changePct: prev ? (change / (prev + s.cash)) * 100 : 0, invested: s.invested, gain,
    gainPct: s.invested ? (gain / s.invested) * 100 : 0, cash: s.cash, mwr: s.mwr, lines, live, snapshotAt: s.at };
}

type L = 'it' | 'en' | 'fr' | 'de' | 'es';
const T: Record<string, Record<L, string>> = {
  title: { it: 'Il tuo portafoglio questa settimana', en: 'Your portfolio this week', fr: 'Votre portefeuille cette semaine', de: 'Dein Portfolio diese Woche', es: 'Tu cartera esta semana' },
  week: { it: 'Settimana dal {a} al {b}', en: 'Week from {a} to {b}', fr: 'Semaine du {a} au {b}', de: 'Woche vom {a} bis {b}', es: 'Semana del {a} al {b}' },
  value: { it: 'Valore del portafoglio', en: 'Portfolio value', fr: 'Valeur du portefeuille', de: 'Portfoliowert', es: 'Valor de la cartera' },
  inweek: { it: 'in settimana', en: 'this week', fr: 'cette semaine', de: 'diese Woche', es: 'esta semana' },
  invested: { it: 'Versato', en: 'Contributed', fr: 'Versé', de: 'Eingezahlt', es: 'Aportado' },
  gain: { it: 'Guadagno totale', en: 'Total gain', fr: 'Gain total', de: 'Gesamtgewinn', es: 'Ganancia total' },
  cash: { it: 'Liquidità', en: 'Cash', fr: 'Liquidité', de: 'Liquidität', es: 'Liquidez' },
  mwr: { it: 'Rendimento annuo', en: 'Annual return', fr: 'Rendement annuel', de: 'Jährliche Rendite', es: 'Rentabilidad anual' },
  positions: { it: 'Posizioni', en: 'Positions', fr: 'Positions', de: 'Positionen', es: 'Posiciones' },
  weight: { it: 'Peso', en: 'Weight', fr: 'Poids', de: 'Anteil', es: 'Peso' },
  wk: { it: 'Settimana', en: 'Week', fr: 'Semaine', de: 'Woche', es: 'Semana' },
  total: { it: 'Dall’acquisto', en: 'Since purchase', fr: 'Depuis l’achat', de: 'Seit Kauf', es: 'Desde la compra' },
  best: { it: 'Meglio in settimana', en: 'Best this week', fr: 'Meilleur cette semaine', de: 'Bester der Woche', es: 'Mejor de la semana' },
  worst: { it: 'Peggio in settimana', en: 'Worst this week', fr: 'Pire cette semaine', de: 'Schwächster der Woche', es: 'Peor de la semana' },
  stale: { it: 'Alcuni prezzi non erano disponibili: per quei titoli vale l’ultimo valore salvato.', en: 'Some prices were unavailable: the last saved value is used for those securities.', fr: 'Certains cours étaient indisponibles : la dernière valeur enregistrée est utilisée.', de: 'Einige Kurse waren nicht verfügbar: Für diese Wertpapiere gilt der zuletzt gespeicherte Wert.', es: 'Algunos precios no estaban disponibles: para esos valores se usa el último valor guardado.' },
  foot: { it: 'Prezzi di chiusura aggiornati dal server. Quote e liquidità sono quelle dell’ultima apertura di Marea ({d}).', en: 'Closing prices updated by the server. Holdings and cash are as of your last Marea session ({d}).', fr: 'Cours de clôture mis à jour par le serveur. Quantités et liquidité datent de votre dernière session Marea ({d}).', de: 'Schlusskurse vom Server aktualisiert. Bestände und Liquidität stammen aus deiner letzten Marea-Sitzung ({d}).', es: 'Precios de cierre actualizados por el servidor. Cantidades y liquidez son las de tu última sesión en Marea ({d}).' },
  open: { it: 'Apri Marea', en: 'Open Marea', fr: 'Ouvrir Marea', de: 'Marea öffnen', es: 'Abrir Marea' },
  off: { it: 'Puoi disattivare questa email in Impostazioni → Email settimanale.', en: 'You can turn this email off in Settings → Weekly email.', fr: 'Vous pouvez désactiver cet e-mail dans Paramètres → E-mail hebdomadaire.', de: 'Du kannst diese E-Mail unter Einstellungen → Wöchentliche E-Mail abschalten.', es: 'Puedes desactivar este correo en Ajustes → Correo semanal.' },
  subject: { it: 'Marea · settimana {s}', en: 'Marea · week {s}', fr: 'Marea · semaine {s}', de: 'Marea · Woche {s}', es: 'Marea · semana {s}' },
};
const LOC: Record<L, string> = { it: 'it-IT', en: 'en-GB', fr: 'fr-FR', de: 'de-DE', es: 'es-ES' };

export function renderWeek(w: Week, lang = 'it', link: string | null = null): { subject: string; html: string; text: string } {
  const l = (Object.keys(LOC).includes(lang) ? lang : 'it') as L;
  const tr = (k: string, v: Record<string, string> = {}) => T[k][l].replace(/\{(\w+)\}/g, (_, x) => v[x] ?? '');
  const eur = (v: number, d = 0, sign = false) => (sign && v > 0 ? '+' : '') + new Intl.NumberFormat(LOC[l], { style: 'currency', currency: 'EUR', maximumFractionDigits: d, minimumFractionDigits: d }).format(v).replace('-', '−');
  const pc = (v: number | null, sign = true, d = 2) => (v == null ? '–' : (sign && v > 0 ? '+' : '') + new Intl.NumberFormat(LOC[l], { maximumFractionDigits: d, minimumFractionDigits: d }).format(v).replace('-', '−') + '%');
  const dt = (d: string) => new Intl.DateTimeFormat(LOC[l], { day: 'numeric', month: 'long' }).format(new Date(d + 'T12:00:00Z'));
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const GAIN = '#0f7a52', LOSS = '#c23a3a', INK = '#0f1b2d', MUTED = '#5b6b7f', LINE = '#e6ebf1', BG = '#f3f6f9', ACC = '#0d7f7a';
  const col = (v: number | null) => (v == null || Math.abs(v) < 0.005 ? INK : v > 0 ? GAIN : LOSS);
  const ranked = w.lines.filter((x) => x.weekPct != null).sort((a, b) => b.weekPct! - a.weekPct!);
  const best = ranked[0], worst = ranked.length > 1 ? ranked[ranked.length - 1] : null;
  const font = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";
  const num = 'font-variant-numeric:tabular-nums;';
  const kpi = (label: string, v: string, color = INK) => `<td width="33%" valign="top" style="padding:14px 16px;border-right:1px solid ${LINE};"><div style="${font}font-size:12px;color:${MUTED};margin-bottom:4px;">${label}</div><div style="${font}${num}font-size:18px;font-weight:700;color:${color};">${v}</div></td>`;
  const rows = w.lines.map((x) => `<tr>
    <td style="padding:10px 0;border-top:1px solid ${LINE};${font}font-size:14px;color:${INK};"><div style="font-weight:600;">${esc(x.name)}</div><div style="font-size:12px;color:${MUTED};">${esc(x.symbol || '')}</div></td>
    <td class="hm" align="right" style="padding:10px 0 10px 8px;border-top:1px solid ${LINE};${font}${num}font-size:13px;color:${MUTED};white-space:nowrap;">${pc(x.weight, false, 1)}</td>
    <td align="right" style="padding:10px 0 10px 8px;border-top:1px solid ${LINE};${font}${num}font-size:13px;font-weight:600;color:${col(x.weekPct)};white-space:nowrap;">${pc(x.weekPct)}</td>
    <td class="hm" align="right" style="padding:10px 0 10px 8px;border-top:1px solid ${LINE};${font}${num}font-size:13px;color:${col(x.gainPct)};white-space:nowrap;">${pc(x.gainPct)}</td>
    <td align="right" style="padding:10px 0 10px 8px;border-top:1px solid ${LINE};${font}${num}font-size:14px;color:${INK};white-space:nowrap;">${eur(x.value)}</td></tr>`).join('');
  const mover = (label: string, x: WeekLine) => `<td width="48%" valign="top" style="padding:14px 16px;background:${BG};border-radius:10px;"><div style="${font}font-size:12px;color:${MUTED};">${label}</div><div style="${font}font-size:14px;font-weight:600;color:${INK};margin-top:4px;">${esc(x.symbol?.replace(/\.[A-Z]+$/, '') || x.name)}</div><div style="${font}${num}font-size:16px;font-weight:700;color:${col(x.weekPct)};margin-top:2px;">${pc(x.weekPct)}</div></td>`;
  const html = `<!doctype html><html lang="${l}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(tr('title'))}</title><style>@media (max-width:480px){.hm{display:none!important}.wrap{padding:16px 6px!important}.big{font-size:30px!important}}</style></head>
<body style="margin:0;padding:0;background:${BG};">
<div style="display:none;max-height:0;overflow:hidden;">${esc(`${eur(w.value)} · ${pc(w.changePct)} ${tr('inweek')}`)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BG};"><tr><td class="wrap" align="center" style="padding:28px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:16px;border:1px solid ${LINE};">
<tr><td style="padding:26px 28px 0;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td style="${font}font-size:16px;font-weight:700;color:${INK};"><span style="display:inline-block;width:22px;height:22px;border-radius:6px;background:${ACC};vertical-align:-5px;margin-right:8px;"></span>Marea</td>
    <td align="right" style="${font}font-size:12px;color:${MUTED};">${esc(tr('week', { a: dt(w.from), b: dt(w.to) }))}</td></tr></table>
</td></tr>
<tr><td style="padding:22px 28px 6px;">
  <div style="${font}font-size:13px;color:${MUTED};">${esc(tr('value'))}</div>
  <div class="big" style="${font}${num}font-size:36px;line-height:1.15;font-weight:750;letter-spacing:-0.02em;color:${INK};margin-top:4px;">${eur(w.value)}</div>
  <div style="${font}${num}font-size:15px;font-weight:600;color:${col(w.change)};margin-top:6px;">${eur(w.change, 0, true)} · ${pc(w.changePct)} <span style="font-weight:400;color:${MUTED};">${esc(tr('inweek'))}</span></div>
</td></tr>
<tr><td style="padding:16px 28px 4px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${LINE};border-radius:12px;border-collapse:separate;"><tr>
  ${kpi(tr('invested'), eur(w.invested))}${kpi(tr('gain'), `${eur(w.gain, 0, true)} <span style="font-size:13px;font-weight:600;">${pc(w.gainPct)}</span>`, col(w.gain))}${kpi(w.mwr != null ? tr('mwr') : tr('cash'), w.mwr != null ? pc(w.mwr) : eur(w.cash), w.mwr != null ? col(w.mwr) : INK).replace(`border-right:1px solid ${LINE};`, '')}
</tr></table></td></tr>
${best && worst ? `<tr><td style="padding:16px 28px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${mover(tr('best'), best)}<td width="4%" style="font-size:0;line-height:0;">&nbsp;</td>${mover(tr('worst'), worst)}</tr></table></td></tr>` : ''}
<tr><td style="padding:22px 28px 6px;">
  <div style="${font}font-size:15px;font-weight:700;color:${INK};margin-bottom:6px;">${esc(tr('positions'))}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
    <tr><td style="${font}font-size:11px;color:${MUTED};padding-bottom:6px;"></td><td class="hm" align="right" style="${font}font-size:11px;color:${MUTED};padding:0 0 6px 8px;">${esc(tr('weight'))}</td><td align="right" style="${font}font-size:11px;color:${MUTED};padding:0 0 6px 8px;">${esc(tr('wk'))}</td><td class="hm" align="right" style="${font}font-size:11px;color:${MUTED};padding:0 0 6px 8px;">${esc(tr('total'))}</td><td></td></tr>
    ${rows}
  </table>
</td></tr>
${w.live ? '' : `<tr><td style="padding:8px 28px 0;${font}font-size:12px;color:${MUTED};">${esc(tr('stale'))}</td></tr>`}
${link ? `<tr><td style="padding:22px 28px 4px;"><a href="${esc(link)}" style="display:inline-block;background:${ACC};color:#ffffff;text-decoration:none;${font}font-size:14px;font-weight:600;padding:11px 18px;border-radius:10px;">${esc(tr('open'))}</a></td></tr>` : ''}
<tr><td style="padding:20px 28px 26px;"><div style="border-top:1px solid ${LINE};padding-top:14px;${font}font-size:11.5px;line-height:1.5;color:${MUTED};">${esc(tr('foot', { d: dt(w.snapshotAt.slice(0, 10)) }))}<br>${esc(tr('off'))}</div></td></tr>
</table></td></tr></table></body></html>`;
  const text = [`Marea — ${tr('week', { a: dt(w.from), b: dt(w.to) })}`, '', `${tr('value')}: ${eur(w.value)} (${eur(w.change, 0, true)}, ${pc(w.changePct)} ${tr('inweek')})`,
    `${tr('invested')}: ${eur(w.invested)} · ${tr('gain')}: ${eur(w.gain, 0, true)} (${pc(w.gainPct)})`, '', `${tr('positions')}:`,
    ...w.lines.map((x) => `- ${x.name}: ${eur(x.value)} · ${tr('wk')} ${pc(x.weekPct)} · ${tr('weight')} ${pc(x.weight, false)}`), '', tr('foot', { d: dt(w.snapshotAt.slice(0, 10)) }), tr('off'), link ? `\n${link}` : ''].join('\n');
  return { subject: tr('subject', { s: `${eur(w.value)} ${pc(w.changePct)}` }), html, text };
}
