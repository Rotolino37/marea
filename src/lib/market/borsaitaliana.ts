// Borsa Italiana: ultimo prezzo dalla scheda pubblica dello strumento (per ISIN).
// La pagina non è un'API documentata: se cambia formato, il servizio ripiega su Yahoo.
import { parseNum } from '../core/parse';
import type { Quote } from '../core/types';
import { getText, NetError } from './http';
import { t } from '../i18n/index.svelte';

export function pageUrl(isin: string, segment: 'etf' | 'azioni' = 'etf'): string {
  return segment === 'etf'
    ? `https://www.borsaitaliana.it/borsa/etf/scheda/${isin}-ETFP.html?lang=it`
    : `https://www.borsaitaliana.it/borsa/azioni/scheda/${isin}.html?lang=it`;
}

/** Estrae i valori dal testo della pagina. Esportata per i test. */
export function parsePage(html: string, symbol: string): Quote {
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
  const num = (re: RegExp) => { const m = text.match(re); return m ? parseNum(m[1]) : null; };
  const pm = text.match(/(\d{1,3}(?:\.\d{3})*,\d{2,4})\s*([+-]?\d+,\d+)\s*%/);
  const price = pm ? parseNum(pm[1]) : null;
  if (price == null) throw new NetError(t('formato della pagina non riconosciuto'));
  const tm = text.match(/Ultimo Contratto:?\s*(\d{2})\/(\d{2})\/(\d{2})\s+(\d{2})[.:](\d{2})[.:](\d{2})/i);
  let time: number | null = null;
  if (tm) {
    const [, d, mo, y, h, mi, s] = tm;
    time = Math.floor(romeToUtc(2000 + +y, +mo, +d, +h, +mi, +s) / 1000);
  }
  const ref = num(/Prezzo di riferimento\s*([\d.,]+)/i);
  const pct = pm ? parseNum(pm[2]) : null;
  const prevClose = ref ?? (pct != null ? price / (1 + pct / 100) : null);
  const phase = text.match(/Fase:?\s*([A-Za-zÀ-ÿ ]{3,30}?)\s+(?:Ultimo|Venue|Mercato|Prezzo)/i)?.[1]?.trim() || null;
  const cur = text.match(/Valuta di Denominazione\s*([A-Z]{3})/i)?.[1] || null;
  return {
    symbol, price, prevClose, time, source: 'borsaitaliana', currency: 'EUR', exchange: 'Borsa Italiana', phase,
    open: num(/Apertura\s*([\d.,]+)/i), high: num(/Max oggi\s*([\d.,]+)/i), low: num(/Min oggi\s*([\d.,]+)/i),
    volume: num(/Volume totale\s*([\d.,]+)/i),
    fundCurrency: cur,
  };
}

/** Ora di Roma → epoch ms, tenendo conto dell'ora legale. */
function romeToUtc(y: number, mo: number, d: number, h: number, mi: number, s: number): number {
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', hour: '2-digit', hour12: false });
  const romeHour = +f.format(new Date(guess));
  const off = ((romeHour - new Date(guess).getUTCHours()) + 24) % 24;
  return guess - off * 3600_000;
}

export async function quote(isin: string, symbol: string, segment: 'etf' | 'azioni' = 'etf'): Promise<Quote> {
  return parsePage(await getText(pageUrl(isin, segment)), symbol);
}
