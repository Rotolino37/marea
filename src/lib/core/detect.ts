// Riconoscimento della riga di intestazione, delle colonne e del formato della banca.
import { norm, type Cell, type Grid } from './parse';
import { tk } from '../i18n/index.svelte';

export type FieldKey =
  | 'date' | 'time' | 'valuedate' | 'description' | 'fulldesc' | 'amount' | 'credit' | 'debit'
  | 'currency' | 'security' | 'isin' | 'ticker' | 'exchange' | 'quantity' | 'price' | 'fee' | 'tax'
  | 'side' | 'category' | 'status' | 'reference';

export interface FieldDef { key: FieldKey; label: string; required?: boolean; hint?: string; syn: string[] }

/** Sinonimi multilingua (IT, EN, DE, FR, ES, NL) già normalizzati con norm(). */
export const FIELDS: FieldDef[] = [
  { key: 'date', label: tk('Data operazione'), required: true, syn: ['data operazione', 'data op', 'data contabile', 'data contabilizzazione', 'data esecuzione', 'data', 'date', 'datetime', 'booking date', 'transaction date', 'trade date', 'posting date', 'completed date', 'buchungstag', 'buchungsdatum', 'datum', 'fecha', 'fecha operacion', 'date operation', 'date de l operation', 'transactiedatum'] },
  { key: 'time', label: tk('Ora'), syn: ['ora', 'time', 'uhrzeit', 'heure', 'hora', 'tijd'] },
  { key: 'valuedate', label: tk('Data valuta'), syn: ['data valuta', 'value date', 'valutadatum', 'valuta datum', 'fecha valor', 'date valeur', 'valuedate'] },
  { key: 'description', label: tk('Descrizione'), required: true, syn: ['descrizione', 'causale', 'description', 'details', 'dettaglio', 'motivo', 'memo', 'narrative', 'beschreibung', 'verwendungszweck', 'buchungstext', 'concepto', 'libelle', 'omschrijving', 'prodotto', 'product', 'produkt', 'produit', 'producto', 'name', 'nome'] },
  { key: 'fulldesc', label: tk('Descrizione completa'), syn: ['descrizione completa', 'descrizione estesa', 'dettagli', 'dettagli operazione', 'full description', 'extended description', 'note', 'notes', 'info'] },
  { key: 'amount', label: tk('Importo con segno'), hint: tk('Una sola colonna, negativa per le uscite'), syn: ['importo', 'importo euro', 'amount', 'total amount', 'totale', 'total', 'gesamt', 'totaal', 'ammontare', 'betrag', 'importe', 'montant', 'montant negocie', 'net amount', 'cash flow', 'mutatie', 'anderung', 'variazione', 'importo eur'] },
  { key: 'credit', label: tk('Entrate'), syn: ['entrate', 'accrediti', 'accredito', 'avere', 'credit', 'credits', 'income', 'haben', 'entradas', 'money in', 'paid in'] },
  { key: 'debit', label: tk('Uscite'), syn: ['uscite', 'addebiti', 'addebito', 'dare', 'debit', 'debits', 'expense', 'soll', 'salidas', 'money out', 'paid out'] },
  { key: 'currency', label: tk('Divisa'), syn: ['divisa', 'currency', 'waehrung', 'wahrung', 'moneda', 'devise', 'ccy', 'valuta divisa'] },
  { key: 'security', label: tk('Nome del titolo'), syn: ['titolo', 'strumento', 'security', 'instrument', 'nome titolo', 'wertpapier', 'asset', 'denominazione', 'security name', 'asset name'] },
  { key: 'isin', label: tk('ISIN'), syn: ['isin', 'codice isin', 'isin code', 'code isin', 'instrument isin'] },
  { key: 'ticker', label: tk('Ticker / simbolo'), syn: ['ticker', 'simbolo', 'symbol', 'ticker symbol', 'codice', 'code'] },
  { key: 'exchange', label: tk('Borsa'), syn: ['borsa', 'borsa di riferimento', 'mercato', 'exchange', 'reference exchange', 'referenzborse', 'borse', 'place', 'bolsa', 'beurs', 'market'] },
  { key: 'quantity', label: tk('Quantità'), syn: ['quantita', 'qta', 'qty', 'quantity', 'shares', 'pezzi', 'anzahl', 'stuck', 'units', 'quantite', 'cantidad', 'aantal', 'numero titoli'] },
  { key: 'price', label: tk('Prezzo unitario'), syn: ['prezzo', 'price', 'price per share', 'kurs', 'cours', 'precio', 'prezzo unitario', 'unit price', 'execution price', 'prezzo esecuzione', 'quotazione', 'koers', 'rate'] },
  { key: 'fee', label: tk('Commissioni'), syn: ['commissioni', 'commissione', 'fee', 'fees', 'costi di transazione', 'transaction costs', 'transaktionskosten', 'gebuhr', 'gebuehr', 'frais', 'comision', 'kosten'] },
  { key: 'tax', label: tk('Imposte'), syn: ['imposte', 'tasse', 'tax', 'taxes', 'steuer', 'steuern', 'impots', 'impuestos', 'belasting'] },
  { key: 'side', label: tk('Tipo operazione'), hint: tk('Acquisto, vendita, dividendo…'), syn: ['tipo operazione', 'tipo', 'type', 'transaction type', 'operazione', 'side', 'buy sell', 'direzione', 'action', 'transaktionsart', 'art', 'sens', 'tipo de operacion'] },
  { key: 'category', label: tk('Categoria'), syn: ['categoria', 'category', 'kategorie', 'asset type', 'assettype', 'asset class', 'account type'] },
  { key: 'status', label: tk('Stato'), syn: ['stato', 'status', 'state', 'estado', 'statut'] },
  { key: 'reference', label: tk('Riferimento'), syn: ['riferimento', 'reference', 'id ordine', 'order id', 'transaction id', 'protocollo', 'referenz', 'id'] },
];

export type Mapping = Partial<Record<FieldKey, number | null>>;

export interface BankFormat { id: string; name: string; note?: string; test: (h: string[]) => boolean }

/** Formati noti: servono per dire all'utente cosa abbiamo riconosciuto e per alcune regole. */
export const BANK_FORMATS: BankFormat[] = [
  { id: 'fineco', name: 'Fineco', test: (h) => h.includes('data operazione') && h.includes('entrate') && h.includes('uscite') && h.includes('descrizione completa') },
  { id: 'degiro', name: 'DEGIRO', note: tk('Le vendite hanno quantità negativa.'), test: (h) => h.some((x) => /isin/.test(x)) && h.some((x) => /^(borsa|referenzborse|reference exchange|beurs|bourse de reference|borsa di riferimento)$/.test(x) || x.includes('referenz')) && h.some((x) => /^(totale|total|gesamt|totaal)$/.test(x)) },
  { id: 'scalable', name: 'Scalable Capital', test: (h) => ['date', 'time', 'status', 'reference', 'description', 'assettype', 'type', 'isin', 'shares'].every((k) => h.includes(k)) },
  { id: 'traderepublic', name: 'Trade Republic', test: (h) => ['datetime', 'account type', 'category', 'asset class', 'symbol', 'shares'].every((k) => h.includes(k)) },
  { id: 'revolut', name: tk('Revolut (investimenti)'), test: (h) => h.includes('ticker') && h.includes('price per share') && h.includes('total amount') },
  { id: 'revolut-bank', name: tk('Revolut (conto)'), test: (h) => h.includes('started date') && h.includes('completed date') && h.includes('product') },
  { id: 'directa', name: 'Directa', test: (h) => h.includes('tipo operazione') && h.includes('isin') && h.some((x) => x.startsWith('importo')) },
];

export function scoreHeader(h: Cell, f: FieldDef): number {
  const n = norm(h);
  if (!n) return 0;
  let best = 0;
  f.syn.forEach((s, i) => {
    const early = 1 - i / (f.syn.length * 4); // i primi sinonimi pesano un po' di più
    if (n === s) best = Math.max(best, 3 * early + 0.5);
    else if (s.length >= 4 && n.length >= 4 && (n.startsWith(s + ' ') || n.endsWith(' ' + s))) best = Math.max(best, 1.6 * early);
    else if (s.length >= 5 && n.includes(s)) best = Math.max(best, 1.2 * early);
  });
  return best;
}

/** Indice della riga di intestazione fra le prime 80 righe (-1 se non trovata). */
export function detectHeader(grid: Grid): number {
  let bestI = -1, bestScore = 1.5;
  for (let i = 0; i < Math.min(80, grid.length); i++) {
    const r = grid[i] || [];
    const strs = r.filter((c) => typeof c === 'string' && c.trim());
    if (strs.length < 2) continue;
    let hits = 0;
    const used = new Set<FieldKey>();
    for (const c of strs) {
      let m = 0, mk: FieldKey | null = null;
      for (const f of FIELDS) { const s = scoreHeader(c, f); if (s > m) { m = s; mk = f.key; } }
      if (mk && m >= 1.2 && !used.has(mk)) { hits += m >= 2.5 ? 1.2 : 0.6; used.add(mk); }
    }
    // le righe di dati hanno numeri: penalizza
    if (r.some((c) => typeof c === 'number' || c instanceof Date)) hits -= 1;
    if (hits > bestScore) { bestScore = hits; bestI = i; }
  }
  return bestI;
}

export function headersOf(grid: Grid, hdr: number): string[] {
  return (grid[hdr] || []).map((x) => (x == null ? '' : String(x)));
}

export function detectFormat(headers: string[]): BankFormat | null {
  const h = headers.map(norm).filter(Boolean);
  return BANK_FORMATS.find((f) => f.test(h)) || null;
}

export function signatureOf(headers: string[]): string {
  return headers.map(norm).filter(Boolean).join('|');
}

/** Associazione automatica colonna → campo, ogni colonna usata una volta sola. */
export function autoMap(headers: string[], grid: Grid, hdr: number): Mapping {
  const cand: { ci: number; k: FieldKey; s: number }[] = [];
  headers.forEach((h, ci) => FIELDS.forEach((f) => { const s = scoreHeader(h, f); if (s > 0) cand.push({ ci, k: f.key, s }); }));
  cand.sort((a, b) => b.s - a.s);
  const map: Mapping = {};
  const usedC = new Set<number>();
  for (const c of cand) {
    if (map[c.k] != null || usedC.has(c.ci)) continue;
    map[c.k] = c.ci; usedC.add(c.ci);
  }
  const sample = (ci: number) => grid.slice(hdr + 1, hdr + 40).map((r) => r?.[ci]).filter((v) => v != null && v !== '');
  // "Valuta" da sola: in italiano può essere la data valuta oppure la divisa
  headers.forEach((h, ci) => {
    if (norm(h) !== 'valuta' || usedC.has(ci)) return;
    const s = sample(ci);
    if (s.length && s.every((v) => /^[A-Za-z]{3}$/.test(String(v).trim()))) { if (map.currency == null) map.currency = ci; }
    else if (map.valuedate == null) map.valuedate = ci;
    usedC.add(ci);
  });
  // una colonna "descrizione"/"nome" che contiene solo ISIN è la colonna ISIN
  for (const k of ['description', 'security', 'ticker'] as FieldKey[]) {
    const ci = map[k];
    if (ci == null || map.isin != null) continue;
    const s = sample(ci);
    if (s.length > 3 && s.every((v) => /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(String(v).trim()))) { map.isin = ci; map[k] = null; }
  }
  // "Prodotto"/"Name" in un file con ISIN è il nome del titolo, non la descrizione dell'operazione
  if (map.isin != null && map.security == null && map.description != null) {
    const h = norm(headers[map.description!]);
    if (/^(prodotto|product|produkt|produit|producto|name|nome)$/.test(h)) {
      map.security = map.description;
      const alt = headers.findIndex((x, i) => !usedC.has(i) && /^(description|descrizione|beschreibung|omschrijving)$/.test(norm(x)));
      map.description = alt >= 0 ? alt : map.security;
    }
  }
  return map;
}

/** Colonna vuota subito a destra di un importo, con codici valuta: formato DEGIRO. */
export function adjacentCurrency(headers: string[], grid: Grid, hdr: number, ci: number | null | undefined): number | null {
  if (ci == null) return null;
  const n = ci + 1;
  if (n >= headers.length || norm(headers[n])) return null;
  const s = grid.slice(hdr + 1, hdr + 30).map((r) => r?.[n]).filter((v) => v != null && v !== '');
  return s.length && s.every((v) => /^[A-Z]{3}$/.test(String(v).trim())) ? n : null;
}

export function isComplete(m: Mapping): boolean {
  return m.date != null && (m.description != null || m.security != null || m.side != null) &&
    (m.amount != null || m.credit != null || m.debit != null || (m.quantity != null && m.price != null));
}
