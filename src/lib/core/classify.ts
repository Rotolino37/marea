// Classificazione dei movimenti: dal testo della descrizione o dalla colonna "tipo".
import { norm, parseNum, type DecimalStyle } from './parse';
import type { Kind } from './types';
import { tk } from '../i18n/index.svelte';

export const ISIN_RX = /\b[A-Z]{2}[A-Z0-9]{9}\d\b/;

const RX = {
  trade: /compravendita|\bacquisto\b|\bvendita\b|\b(buy|sell|bought|sold|purchase)\b|\b(kauf|verkauf)\b|\b(achat|vente)\b|\b(compra|venta)\b|\b(aankoop|verkoop)\b|sottoscrizione|ordine eseguito|eseguito|savings plan|sparplan/i,
  tax: /\briten|ritenut|\brit\.|imposta|bollo|tobin|\bftt\b|\btax\b|taxes|steuer|withholding|tassa|\bimp\.|capital gain|\bkest\b|impot|belasting|soli/i,
  dividend: /dividend|cedola|coupon|\bdiv\.|ausschuttung|ausschüttung|distribution|ertrag/i,
  interest: /interess|interest|\bzins|interet|rente\b/i,
  fee: /canone|commission|spese|\bfees?\b|\bcosti?\b|geb(u|ü)hr|frais|abbonamento|competenze|push|custody|custodia|kosten|prime\+?/i,
  transfer: /bonifico|giroconto|accredito|versamento|prelievo|trasferimento|\bsepa\b|transfer|\bwire\b|deposit|withdraw|uberweisung|überweisung|virement|incasso|stipendio|salary|spostamento|ricarica|top.?up|einzahlung|auszahlung|storting|opname|ideal|sofort/i,
};

/** Tipo dalla colonna "tipo operazione" (valori come BUY, Kauf, SELL - MARKET, Distribution…). */
export function kindFromType(raw: string): Kind | null {
  const v = norm(raw);
  if (!v) return null;
  if (/\b(buy|kauf|acquisto|acq|achat|compra|aankoop|purchase|bought|savings plan|sparplan|piano|pac|sottoscrizione|b)\b/.test(v) && !/\bsell|verkauf|vendita\b/.test(v)) return 'buy';
  if (/\b(sell|verkauf|vendita|vente|venta|verkoop|sale|sold|rimborso|s)\b/.test(v)) return 'sell';
  if (/dividend|distribution|ausschuttung|cedola|coupon|ertrag/.test(v)) return 'dividend';
  if (/interest|zins|interess|interet/.test(v)) return 'interest';
  if (/tax|steuer|imposta|ritenut|withholding|impot/.test(v)) return 'tax';
  if (/fee|gebuhr|commission|frais|custody|canone|cost/.test(v)) return 'fee';
  if (/withdraw|auszahlung|prelievo|transfer out|payout|outgoing/.test(v)) return 'withdrawal';
  if (/deposit|einzahlung|versamento|top up|topup|transfer in|incoming|accredito/.test(v)) return 'deposit';
  return null;
}

export function extractQty(t: string, style: DecimalStyle): number | null {
  const pats = [
    /qta\s*\/?\s*val\.?\s*nom\.?\s*([\d.,]+)/i,
    /(?:quantit[àa]|qta|qty|quantity|shares|pz\.?|st(?:ü|u)ck|anzahl)\s*[:=]?\s*([\d.,]+)/i,
    /\b([\d.,]+)\s*(?:shares|azioni|quote|pz|units|st(?:ü|u)ck)\b/i,
    /\b(?:buy|sell|bought|sold|acquisto|vendita|kauf|verkauf)\s+([\d.,]+)\b/i,
  ];
  for (const p of pats) {
    const m = t.match(p);
    if (m) { const q = parseNum(m[1], style); if (q && q > 0) return q; }
  }
  return null;
}

export function extractAlias(t: string): string | null {
  let m = t.match(/compravendita titoli\s+(.*?)\s+qta/i);
  if (m) return m[1].trim();
  const isin = t.match(ISIN_RX);
  if (isin) return isin[0];
  m = t.match(/\b(?:buy|sell|bought|sold|acquisto|vendita|kauf|verkauf|purchase)\b\s*(?:[\d.,]+\s*(?:x|shares|azioni|pz)?\s*)?(.*?)(?:\s+(?:@|at|a|qty|qta|quantity)\b|\s*[,;(]|$)/i);
  if (m && m[1].trim().length > 2) return m[1].trim();
  return null;
}

export interface TextClass { kind: Kind; sure: boolean; alias?: string | null; quantity?: number | null }

/** Classificazione dal solo testo (estratti conto bancari senza colonne titolo/quantità). */
export function classifyText(desc: string, full: string, amount: number, style: DecimalStyle): TextClass {
  const d = desc || '', t = `${d} ${full || ''}`.trim();
  const qty = extractQty(full || d, style) ?? extractQty(t, style);
  if (RX.trade.test(d) && qty) return { kind: amount < 0 ? 'buy' : 'sell', sure: true, alias: extractAlias(full || d) ?? extractAlias(t), quantity: qty };
  if (RX.tax.test(d)) return { kind: 'tax', sure: true };
  if (RX.dividend.test(d)) return { kind: 'dividend', sure: true };
  if (RX.interest.test(d)) return { kind: 'interest', sure: true };
  if (RX.fee.test(d)) return { kind: 'fee', sure: true };
  if (RX.transfer.test(t)) return { kind: amount >= 0 ? 'deposit' : 'withdrawal', sure: true };
  if (RX.trade.test(t) && qty) return { kind: amount < 0 ? 'buy' : 'sell', sure: true, alias: extractAlias(t), quantity: qty };
  if (RX.tax.test(t)) return { kind: 'tax', sure: false };
  if (RX.fee.test(t)) return { kind: 'fee', sure: false };
  return { kind: amount >= 0 ? 'deposit' : 'withdrawal', sure: false };
}

/** Chiave per raggruppare righe simili ("Bonifico Istantaneo", "BUY - MARKET"…), senza numeri e date. */
export function groupKey(typeRaw: string | null, desc: string): string {
  if (typeRaw && typeRaw.trim()) return 'tipo:' + norm(typeRaw);
  const words = norm(desc).split(' ').filter((w) => w && !/\d/.test(w)).slice(0, 3);
  return 'desc:' + (words.join(' ') || '(vuota)');
}

/** Sottocategoria fiscale, per il dettaglio del report. */
export function taxSub(text: string): string {
  const x = norm(text);
  if (/bollo/.test(x)) return tk('Imposta di bollo');
  if (/tobin|ftt/.test(x)) return tk('Tobin tax');
  if (/(etf armoniz|plusval|capital gain|post 44)/.test(x) && !/dividend|\bdiv\b/.test(x)) return tk('Imposta sulle plusvalenze realizzate');
  return tk('Ritenute su dividendi e interessi');
}

/** Righe da non contabilizzare (stato "in attesa", "pending", "non contabilizzato"…). */
export function isPendingStatus(s: unknown): boolean {
  const v = norm(s);
  if (!v) return false;
  return /(non contabilizzat|pending|in attesa|in lavorazione|rejected|cancel|annullat|storn|failed|declined|reverted|vorgemerkt)/.test(v);
}
