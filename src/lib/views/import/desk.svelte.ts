import { checkTrades, tradeDetails, type TradeDetail, type TradePoint } from '../../core/recognize';
import { validIsin, type Signal } from '../../core/evidence';
import type { Alternative, Hints, Hist, Suggestion } from '../../core/identify';
import type { ImportRow, Tx } from '../../core/types';
import { exchangeOfSymbol } from '../../core/markets';
import { borsaFacts, exchangeById, exchangeIdOf, factsOfSymbol, fxFor, probe, suffixFor, symbolFor, withSuffix, type Fx } from '../../market/resolve';

export type Field = 'exId' | 'symbol' | 'isin' | 'name' | 'ter';

export interface TradeEdit { fee?: number | null; price?: number | null }

export interface TitleRow {
  alias: string; idx: number[]; skip: boolean; busy: boolean; note: string | null;
  symbol: string; name: string; isin: string; exId: string; ter: string; type: string | null; currency: string | null; fund: string | null;
  ref: { isin: string | null; ter: number | null };
  hist: Hist | null; fx: Fx | null; fxMissing: boolean; price: number | null; shift: number | null; confident: boolean; alternatives: Alternative[];
  open: boolean; log: string[]; locks: Partial<Record<Field, boolean>>; signals: Signal[]; confidence: number; seq: number;
}

const blank = (alias: string, idx: number[]): TitleRow => ({
  alias, idx, skip: false, busy: false, note: null, symbol: '', name: '', isin: '', exId: '', ter: '', type: null, currency: null, fund: null,
  ref: { isin: null, ter: null }, hist: null, fx: null, fxMissing: false, price: null, shift: null, confident: false, alternatives: [], open: false, log: [], locks: {}, signals: [], confidence: 0, seq: 0,
});

const toNum = (s: string) => { const v = parseFloat(s.replace(',', '.')); return Number.isFinite(v) ? v : null; };

export class TitleDesk {
  rows = $state<TitleRow[]>([]);
  edits = $state<Record<number, TradeEdit>>({});
  fee = $state('');
  busy = $state(false);
  progress = $state<{ done: number; total: number } | null>(null);
  shift = $state<number | null>(null);
  source: () => ImportRow[] = () => [];
  private tx: ((row: TitleRow) => Tx[]) | null = null;
  private ctx: { prefer: string[]; acct: string } = { prefer: [], acct: 'EUR' };

  setup(rows: ImportRow[], idx: number[], linked: Set<string>) {
    this.source = () => rows;
    const by = new Map<string, number[]>();
    for (const i of idx) {
      const r = rows[i];
      if (!r.alias || (r.kind !== 'buy' && r.kind !== 'sell') || linked.has(r.alias)) continue;
      by.set(r.alias, [...(by.get(r.alias) || []), i]);
    }
    const prev = new Map(this.rows.map((r) => [r.alias, r]));
    this.rows = [...by.entries()].sort((a, b) => b[1].length - a[1].length).map(([alias, ix]) => ({ ...(prev.get(alias) ?? blank(alias, ix)), idx: ix }));
  }

  point(i: number): TradePoint {
    const r = this.source()[i];
    const e = this.edits[i] || {};
    const amount = Math.abs(r.amount), qty = r.quantity || 0;
    const base = { date: r.date, qty, amount, side: (r.kind === 'sell' ? 'sell' : 'buy') as 'buy' | 'sell' };
    if (e.price != null) return { ...base, price: e.price, fee: null };
    const fee = e.fee !== undefined ? e.fee : r.fee != null ? Math.abs(r.fee) : toNum(this.fee);
    if (fee != null) return { ...base, fee, price: null };
    const derived = r.price != null && Math.abs(r.price * qty - amount) <= Math.max(0.011, amount * 1e-6);
    return { ...base, fee: null, price: derived ? null : r.price };
  }

  effective(i: number): { fee: number | null; price: number | null } {
    const p = this.point(i);
    if (p.price != null) return { fee: +(p.side === 'buy' ? p.amount - p.qty * p.price : p.qty * p.price - p.amount).toFixed(2), price: p.price };
    if (p.fee != null) return { fee: p.fee, price: p.side === 'buy' ? (p.amount - p.fee) / p.qty : (p.amount + p.fee) / p.qty };
    return { fee: null, price: null };
  }

  details(row: TitleRow): TradeDetail[] {
    if (!row.hist) return [];
    const pts = row.idx.map((i) => this.point(i));
    const o = { splits: row.hist.splits, fx: row.fx ?? undefined };
    const shift = row.shift ?? checkTrades(pts, row.hist.bars, o).shift;
    return tradeDetails(pts, row.hist.bars, shift, o);
  }

  status(row: TitleRow): 'skip' | 'busy' | 'none' | 'ok' | 'warn' {
    if (row.skip) return 'skip';
    if (row.busy) return 'busy';
    if (!row.symbol || !row.hist || row.fxMissing) return 'none';
    return this.details(row).every((d) => d.status === 'ok') ? 'ok' : 'warn';
  }

  isinWarn(row: TitleRow) { return !!row.ref.isin && !!row.isin && row.isin.toUpperCase() !== row.ref.isin.toUpperCase(); }
  terWarn(row: TitleRow) { const v = toNum(row.ter); return row.ref.ter != null && v != null && Math.abs(v - row.ref.ter) > 0.005; }

  private from(row: TitleRow) {
    const first = row.idx.map((i) => this.source()[i].date).sort()[0];
    return new Date(Date.parse(first) - 20 * 864e5).toISOString().slice(0, 10);
  }

  async load(row: TitleRow, symbol: string, keepName = false) {
    row.busy = true;
    const seq = row.seq;
    try {
      const p = await probe(symbol, this.from(row));
      if (row.seq !== seq) return;
      row.symbol = symbol;
      row.exId = exchangeIdOf(symbol);
      row.hist = p.hist; row.price = p.price; row.currency = p.currency;
      if (!keepName || !row.name) row.name = p.name || row.name;
      row.note = p.hist ? null : 'nodata';
      row.fx = null; row.fxMissing = false;
      if (p.hist && p.currency && p.currency !== 'EUR') {
        row.fx = await fxFor(p.currency, this.from(row));
        row.fxMissing = !row.fx;
      }
      if (p.hist && !row.fxMissing) {
        const pts = row.idx.map((i) => this.point(i));
        row.shift = this.shift ?? checkTrades(pts, p.hist.bars, { splits: p.hist.splits, fx: row.fx ?? undefined }).shift;
      }
      if (row.isin && /\.MI$/.test(symbol)) {
        const f = await borsaFacts(row.isin);
        if (f) { row.ref.ter = f.ter ?? row.ref.ter; row.fund = row.fund ?? f.fund; if (!row.ter && f.ter != null) row.ter = String(f.ter); }
      }
    } finally { if (row.seq === seq) row.busy = false; }
  }

  private lock(row: TitleRow, f: Field, on: boolean) { row.locks = { ...row.locks, [f]: on }; row.note = null; return ++row.seq; }

  unlock(row: TitleRow) {
    row.seq++;
    Object.assign(row, { ...blank(row.alias, row.idx), skip: row.skip, open: row.open, seq: row.seq });
    return this.refine(row, row.seq);
  }

  async setExchange(row: TitleRow, exId: string) {
    const ex = exchangeById(exId);
    const seq = this.lock(row, 'exId', !!ex);
    row.exId = exId;
    if (!ex) return;
    row.locks = { ...row.locks, symbol: false };
    row.busy = true;
    const sym = await symbolFor(row.isin || row.ref.isin, row.symbol, ex);
    if (row.seq !== seq) return;
    row.busy = false;
    if (sym) await this.load(row, sym, true);
    await this.settle(row, seq);
  }

  async setTicker(row: TitleRow, raw: string) {
    const sym = withSuffix(raw, exchangeById(row.exId) || (row.symbol ? exchangeOfSymbol(row.symbol) : null));
    const seq = this.lock(row, 'symbol', !!sym);
    if (!sym) { row.symbol = ''; row.hist = null; row.signals = []; return this.refine(row, seq); }
    row.alternatives = [];
    if (!row.locks.isin) { row.isin = ''; row.ref = { isin: null, ter: null }; }
    if (!row.locks.ter) row.ter = '';
    await this.load(row, sym, !!row.locks.name);
    const f = row.seq === seq && !row.locks.isin ? await factsOfSymbol(sym).catch(() => null) : null;
    if (f && row.seq === seq) {
      row.isin = f.isin; row.ref = { isin: f.isin, ter: f.ter }; row.fund = f.fund;
      if (!row.locks.ter && f.ter != null) row.ter = String(f.ter);
      if (!row.name) row.name = f.name;
    }
    await this.judge(row, seq);
  }

  async setIsin(row: TitleRow, raw: string) {
    row.isin = raw.trim().toUpperCase();
    const seq = this.lock(row, 'isin', !!row.isin);
    if (!row.isin) return this.refine(row, seq);
    if (!validIsin(row.isin)) { row.note = 'badisin'; return; }
    const ex = exchangeById(row.exId || 'MIL');
    if (ex && !row.locks.symbol) {
      row.busy = true;
      const sym = await symbolFor(row.isin, row.symbol, ex);
      if (row.seq !== seq) return;
      row.busy = false;
      if (!row.locks.ter) row.ter = '';
      if (sym && sym !== row.symbol) await this.load(row, sym, !!row.locks.name);
    }
    await this.settle(row, seq);
  }

  async setName(row: TitleRow, raw: string) {
    row.name = raw.trim();
    const seq = this.lock(row, 'name', !!row.name);
    await this.refine(row, seq);
  }

  async setTer(row: TitleRow, raw: string) {
    row.ter = raw.trim();
    await this.settle(row, this.lock(row, 'ter', !!row.ter));
  }

  private hints(row: TitleRow): Hints {
    const ex = row.locks.exId ? exchangeById(row.exId) : null;
    return {
      isin: row.locks.isin && validIsin(row.isin) ? row.isin : null, symbol: row.locks.symbol ? row.symbol : null, suffix: ex ? suffixFor(ex) : null,
      name: row.locks.name ? row.name : null, ter: row.locks.ter ? toNum(row.ter) : null,
    };
  }

  private async settle(row: TitleRow, seq: number) {
    if (row.seq !== seq) return;
    if (this.status(row) === 'ok') await this.judge(row, seq); else await this.refine(row, seq);
  }

  private async judge(row: TitleRow, seq: number) {
    if (!this.tx || !row.symbol) return;
    const { recognize } = await import('../../market/recognize');
    const s = await recognize(row.alias, this.tx(row), { ...this.ctx, hints: { ...this.hints(row), symbol: row.symbol, isin: validIsin(row.isin) ? row.isin : null } }).catch(() => null);
    if (s && row.seq === seq) { row.signals = s.signals; row.confidence = s.confidence; row.confident = s.confident; }
  }

  async refine(row: TitleRow, seq = ++row.seq) {
    if (!this.tx || row.skip) return;
    const { recognize } = await import('../../market/recognize');
    row.busy = true; row.log = [];
    const s = await recognize(row.alias, this.tx(row), { ...this.ctx, hints: this.hints(row), shifts: this.shift != null ? [this.shift] : undefined, log: (m) => { row.log.push(m); } }).catch(() => null);
    if (row.seq !== seq) return;
    if (s) await this.apply(row, s);
    else { row.busy = false; row.signals = []; if (!row.hist) row.note = 'notfound'; }
  }

  private async apply(row: TitleRow, s: Suggestion) {
    const k = row.locks;
    if (!k.name) row.name = s.name;
    if (!k.isin) row.isin = s.isin || '';
    if (!k.ter) row.ter = s.ter != null ? String(s.ter) : '';
    row.type = s.type; row.fund = s.fund; row.currency = s.currency;
    row.ref = { isin: s.isin, ter: s.ter }; row.confident = s.confident; row.alternatives = s.alternatives; row.shift = s.shift; row.signals = s.signals; row.confidence = s.confidence;
    if (s.confident && s.total >= 3 && this.shift == null) this.shift = s.shift;
    await this.load(row, s.symbol, true);
  }

  async setAll(exId: string) {
    await Promise.all(this.rows.filter((r) => !r.skip && r.exId !== exId).map((r) => this.setExchange(r, exId)));
  }

  async recognize(tx: (row: TitleRow) => Tx[], ctx: { prefer: string[]; acct: string }) {
    if (this.busy) return;
    this.busy = true;
    this.tx = tx; this.ctx = ctx;
    const { recognize } = await import('../../market/recognize');
    const todo = this.rows.filter((r) => !r.skip && !r.symbol);
    this.progress = { done: 0, total: todo.length };
    try {
      for (const row of todo) {
        row.busy = true; row.log = [];
        const seq = row.seq;
        const log = (m: string) => { row.log.push(m); };
        let s = await recognize(row.alias, tx(row), { ...ctx, hints: this.hints(row), shifts: this.shift != null ? [this.shift] : undefined, log }).catch(() => null);
        if (!s && this.shift != null) s = await recognize(row.alias, tx(row), { ...ctx, hints: this.hints(row), log }).catch(() => null);
        if (row.seq !== seq) { this.progress = { done: this.progress!.done + 1, total: todo.length }; continue; }
        if (s) await this.apply(row, s);
        else { row.busy = false; row.note = 'notfound'; }
        this.progress = { done: this.progress!.done + 1, total: todo.length };
      }
    } finally { this.busy = false; this.progress = null; }
  }
}
