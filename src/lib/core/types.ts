import { tk } from '../i18n/index.svelte';

export type Kind = 'deposit' | 'withdrawal' | 'buy' | 'sell' | 'dividend' | 'interest' | 'tax' | 'fee' | 'other' | 'ignore';

export const KIND_LABEL: Record<Kind, string> = {
  deposit: tk('Versamento'), withdrawal: tk('Prelievo'), buy: tk('Acquisto'), sell: tk('Vendita'), dividend: tk('Dividendo'),
  interest: tk('Interessi'), tax: tk('Imposta'), fee: tk('Commissione'), other: tk('Altro'), ignore: tk('Da ignorare'),
};
export const KINDS = Object.keys(KIND_LABEL) as Kind[];

/** Riga letta dal file, prima di finire nel database. */
export interface ImportRow {
  i: number;                // riga nel file
  date: string;             // YYYY-MM-DD
  valueDate: string | null;
  description: string;
  fullDesc: string | null;
  amount: number;           // nella valuta del conto, con segno
  currency: string;
  kind: Kind;
  /** true se il tipo deriva da una regola sicura; false se va confermato dall'utente */
  sure: boolean;
  /** chiave usata per raggruppare righe simili nella revisione */
  group: string;
  alias: string | null;     // nome del titolo come appare nel file
  isin: string | null;
  ticker: string | null;
  exchange: string | null;
  quantity: number | null;
  price: number | null;
  fee: number | null;
  tax: number | null;
  pending: boolean;         // movimento non ancora contabilizzato
}

export interface Account { id: number; name: string; currency: string; created: string }

export interface Tx {
  id: number; account_id: number; import_id: number | null; date: string; value_date: string | null;
  amount: number; currency: string; description: string; full_desc: string | null; kind: Kind;
  alias: string | null; isin: string | null; exchange?: string | null; quantity: number | null; price: number | null;
  fee: number | null; tax: number | null; ord: number; fingerprint: string;
}

export interface Instrument {
  id: number; symbol: string; name: string | null; isin: string | null; exchange: string | null;
  mic: string | null; currency: string | null; fund_currency: string | null; type: string | null;
  manual_price: number | null; manual_ts: string | null;
  ter?: number | null;
}

export interface AliasLink { alias: string; instrument_id: number | null; confirmed: number }

export interface ImportRecord { id: number; account_id: number; filename: string; at: string; rows_total: number; rows_new: number; rows_dup: number }

export interface Candle { t: number; o: number; h: number; l: number; c: number; v: number }

export type MarketState = 'open' | 'pre' | 'post' | 'closed' | 'holiday' | 'unknown';

export interface Quote {
  symbol: string;
  price: number | null;
  prevClose: number | null;
  open?: number | null; high?: number | null; low?: number | null; volume?: number | null;
  currency: string | null;
  time: number | null;      // epoch s dell'ultimo scambio
  source: 'borsaitaliana' | 'yahoo' | 'cache' | 'manual' | 'demo';
  exchange?: string | null;
  name?: string | null;
  phase?: string | null;    // fase dichiarata dalla borsa, se disponibile
  fundCurrency?: string | null; // valuta di denominazione del fondo (es. USD per un ETF quotato in EUR)
  error?: string;
}
