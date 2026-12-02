// "Se avessi investito in…": gli stessi soldi, negli stessi giorni, in un portafoglio standard.
import { valueAt, type Series, type SeriesPoint } from './engine';
import { tk } from '../i18n/index.svelte';

export interface Model { id: string; name: string; note: string; parts: { symbol: string; w: number; label: string }[] }

/** Portafogli modello ispirati a quelli più diffusi su justETF ed extraETF, con ETF quotati in euro. */
export const MODELS: Model[] = [
  { id: 'world', name: tk('Solo MSCI World'), note: tk('Azioni dei Paesi sviluppati, il classico ETF unico.'), parts: [{ symbol: 'SWDA.MI', w: 1, label: 'iShares Core MSCI World' }] },
  { id: 'allworld', name: tk('FTSE All-World'), note: tk('Sviluppati ed emergenti in un solo ETF.'), parts: [{ symbol: 'VWCE.DE', w: 1, label: 'Vanguard FTSE All-World' }] },
  { id: 'sp500', name: tk('Solo S&P 500'), note: tk('Le 500 maggiori aziende americane.'), parts: [{ symbol: 'CSSPX.MI', w: 1, label: 'iShares Core S&P 500' }] },
  { id: 'world-em', name: tk('Mondo 88/12'), note: tk('88% Paesi sviluppati e 12% emergenti, come l’indice mondiale.'), parts: [{ symbol: 'SWDA.MI', w: 0.88, label: 'iShares Core MSCI World' }, { symbol: 'EIMI.MI', w: 0.12, label: 'iShares Core MSCI EM IMI' }] },
  { id: '6040', name: tk('60/40 azioni e obbligazioni'), note: tk('Il bilanciato classico: 60% azioni mondiali, 40% obbligazioni globali coperte in euro.'), parts: [{ symbol: 'SWDA.MI', w: 0.6, label: 'iShares Core MSCI World' }, { symbol: 'AGGH.MI', w: 0.4, label: 'iShares Core Global Aggregate Bond EUR Hedged' }] },
  { id: 'gold', name: tk('80/20 azioni e oro'), note: tk('Azioni mondiali con una quota di oro fisico.'), parts: [{ symbol: 'SWDA.MI', w: 0.8, label: 'iShares Core MSCI World' }, { symbol: 'SGLD.MI', w: 0.2, label: 'Invesco Physical Gold' }] },
];

/**
 * Replica i flussi dei tuoi acquisti e vendite (series[i].traded) sul modello, senza ribilanciare.
 * Restituisce il valore del modello giorno per giorno; null se manca lo storico di un ETF.
 */
export function simulateModel(series: SeriesPoint[], parts: { symbol: string; w: number }[], history: Record<string, Series>): number[] | null {
  if (parts.some((p) => !history[p.symbol]?.length)) return null;
  const units = parts.map(() => 0);
  const out: number[] = [];
  let prev = 0;
  for (const p of series) {
    const flow = p.traded - prev;
    prev = p.traded;
    const prices = parts.map((x) => valueAt(history[x.symbol], p.d));
    if (prices.some((x) => x == null)) {
      // ETF non ancora quotato in quella data: il flusso resta in liquidità
      out.push((out[out.length - 1] || 0) + flow);
      continue;
    }
    const value = parts.reduce((s, _, i) => s + units[i] * prices[i]!, 0);
    if (flow > 0) parts.forEach((x, i) => (units[i] += (flow * x.w) / prices[i]!));
    else if (flow < 0 && value > 0) { const k = Math.max(0, 1 + flow / value); for (let i = 0; i < units.length; i++) units[i] *= k; }
    out.push(parts.reduce((s, _, i) => s + units[i] * prices[i]!, 0));
  }
  return out;
}

/** Quando parte il primo prezzo disponibile di tutti gli ETF del modello. */
export function modelStart(parts: { symbol: string }[], history: Record<string, Series>): string | null {
  let start = '';
  for (const p of parts) { const h = history[p.symbol]; if (!h?.length) return null; if (h[0][0] > start) start = h[0][0]; }
  return start;
}
