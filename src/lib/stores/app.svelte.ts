// Stato globale dell'app (Svelte 5, rune).
import { computePortfolio, fxSymbol, type MarketData, type PortfolioResult, type Series, valueAt } from '../core/engine';
import type { Account, AliasLink, ImportRecord, Instrument, Quote, Tx } from '../core/types';
import { isTauri, openDb, useDb, type Db } from '../data/db';
import type { VaultHeader } from '../data/vault';
import { linkAlias, loadAll, loadSplits, setSetting, type Profile } from '../data/repo';
import type { Suggestion } from '../market/recognize';
import { t } from '../i18n/index.svelte';
import { compareVersions, isPrerelease, newerVersion } from '../core/version';
import { demoMode, getHistory, getQuote, invalidateQuotes } from '../market/service';

export type Route =
  | { name: 'overview' } | { name: 'asset'; key: string } | { name: 'movements' } | { name: 'instruments' }
  | { name: 'import' } | { name: 'report' } | { name: 'plan' };

export const APP_REPO = 'Rotolino37/marea';
/** Repository pubblico con installer e note: l'app controlla gli aggiornamenti da qui (il codice resta privato). */
export const RELEASES_REPO = 'Rotolino37/marea-releases';

export interface UpdateInfo { version: string; url: string; notes: string; asset: string | null }

export interface Toast { id: number; text: string; tone?: 'ok' | 'bad' }

function parseHash(): Route {
  const h = location.hash.replace(/^#\/?/, '');
  const [name, ...rest] = h.split('/');
  if (name === 'asset' && rest[0]) return { name: 'asset', key: decodeURIComponent(rest.join('/')) };
  if (['movements', 'instruments', 'import', 'report', 'plan'].includes(name)) return { name } as Route;
  return { name: 'overview' };
}

class AppState {
  db: Db | null = null;
  ready = $state(false);
  locked = $state(false);
  vault = $state<VaultHeader | null>(null);
  get protected(): boolean { return !!this.vault; }
  fatal = $state<string | null>(null);
  accounts = $state<Account[]>([]);
  tx = $state<Tx[]>([]);
  aliases = $state<AliasLink[]>([]);
  instruments = $state<Instrument[]>([]);
  imports = $state<ImportRecord[]>([]);
  profiles = $state<Profile[]>([]);
  settings = $state<Record<string, string>>({});
  quotes = $state<Record<string, Quote>>({});
  history = $state<Record<string, Series>>({});
  histCurrency = $state<Record<string, string>>({});
  splits = $state<Record<string, Record<string, number>>>({});
  suggestions = $state<Suggestion[]>([]);
  recognizing = $state(false);
  marketBusy = $state(false);
  marketError = $state<string | null>(null);
  lastUpdate = $state(0);
  route = $state<Route>(parseHash());
  account = $state<number | 'all'>('all');
  toasts = $state<Toast[]>([]);
  tourOpen = $state(false);
  settingsOpen = $state(false);
  update = $state<UpdateInfo | null>(null);
  updateOpen = $state(false);
  version = $state('2026.12.1-beta.3');
  clock = $state(Date.now());

  get displayCurrency(): 'EUR' | 'USD' { return this.settings.display_currency === 'USD' ? 'USD' : 'EUR'; }
  get taxRate(): number { const v = parseFloat(this.settings.tax_rate); return Number.isFinite(v) ? v : 26; }
  /** Aggiornamenti beta: scelta dell'utente; se non l'ha mai fatta, attivi solo se usa già una beta. */
  get betaUpdates(): boolean { const v = this.settings.beta_updates; return v === '1' || (v !== '0' && isPrerelease(this.version)); }
  get preferExchange(): boolean { return this.settings.prefer_exchange !== '0'; }
  get demo(): boolean { return demoMode(); }

  currencyOf = (inst: Instrument): string =>
    this.quotes[inst.symbol]?.currency || this.histCurrency[inst.symbol] || inst.currency || 'EUR';

  market = $derived.by<MarketData>(() => ({ history: this.history, quotes: this.quotes, currencyOf: this.currencyOf, splits: this.splits }));

  result = $derived.by<PortfolioResult>(() =>
    computePortfolio(this.tx, this.aliases, this.instruments, this.market, { accountId: this.account, taxRate: this.taxRate }));

  /** Converte un importo in EUR nella valuta di visualizzazione (al cambio della data, se indicata). */
  disp = (eur: number, d?: string): number => {
    if (this.displayCurrency === 'EUR') return eur;
    const sym = fxSymbol('USD');
    const fx = d ? valueAt(this.history[sym], d) ?? this.quotes[sym]?.price : this.quotes[sym]?.price ?? valueAt(this.history[sym], '9999');
    return fx ? eur * fx : eur;
  };

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('hashchange', () => { this.route = parseHash(); });
      setInterval(() => { this.clock = Date.now(); }, 30_000);
    }
  }

  go(r: Route) {
    const h = r.name === 'overview' ? '#/' : r.name === 'asset' ? `#/asset/${encodeURIComponent(r.key)}` : `#/${r.name}`;
    if (location.hash !== h) location.hash = h; else this.route = r;
    document.getElementById('main')?.scrollTo({ top: 0 });
  }

  toast(text: string, tone?: 'ok' | 'bad') {
    const id = Date.now() + Math.random();
    this.toasts = [...this.toasts, { id, text, tone }];
    setTimeout(() => { this.toasts = this.toasts.filter((t) => t.id !== id); }, 4500);
  }

  async init() {
    try {
      if (isTauri()) {
        const v = await import('../data/vault');
        if (await v.vaultExists()) { this.vault = await v.readHeader(); this.locked = true; return; }
      }
      await this.start();
    } catch (e) {
      this.fatal = (e as Error).message || String(e);
    }
  }

  /** Chiave dati ottenuta dalla schermata di sblocco: apre l'archivio cifrato e avvia l'app. */
  async unlock(dek: Uint8Array) {
    const v = await import('../data/vault');
    const db = await v.openVaultDb(dek, this.vault!);
    useDb(db);
    this.locked = false;
    try { await this.start(); } catch (e) { this.fatal = (e as Error).message || String(e); }
  }

  /** Salva e richiude l'archivio: torna la schermata di sblocco. */
  async lock() {
    if (!this.protected) return;
    await this.db?.persist?.();
    location.reload();
  }

  private async start() {
    {
      this.db = await openDb();
      if (this.demo) {
        const { seedDemo } = await import('../market/seed');
        await seedDemo(this.db);
      }
      await this.reload();
      if (isTauri()) {
        try { const { getVersion } = await import('@tauri-apps/api/app'); this.version = await getVersion(); } catch { /* */ }
      }
      this.ready = true;
      // il tutorial compare una sola volta in assoluto, anche dopo gli aggiornamenti
      if (!this.settings.tour_version) this.tourOpen = true;
      await this.refreshMarket(false, true);
      setInterval(() => { if (!document.hidden) this.refreshMarket(false); }, 20_000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) this.refreshMarket(false); });
      this.checkUpdate();
      setInterval(() => this.checkUpdate(), 6 * 3600_000);
      this.autoBackup();
      this.watchIdle();
    }
  }

  /** Blocco automatico dopo un periodo di inattività (solo con l'archivio cifrato). */
  private watchIdle() {
    let last = Date.now();
    const bump = () => { last = Date.now(); };
    for (const ev of ['pointermove', 'keydown', 'wheel', 'pointerdown']) window.addEventListener(ev, bump, { passive: true });
    setInterval(() => {
      const min = +this.settings.lock_after || 0;
      if (this.protected && min > 0 && Date.now() - last > min * 60_000) this.lock();
    }, 15_000);
  }

  /** Copia automatica nella cartella scelta, se è il momento. */
  async autoBackup(force = false): Promise<string | null> {
    const dest = this.settings.backup_dir;
    if (!isTauri() || !dest) return null;
    const every = { start: 0, day: 864e5, week: 7 * 864e5 }[this.settings.backup_every as 'start' | 'day' | 'week'] ?? 864e5;
    const last = Date.parse(this.settings.backup_last || '') || 0;
    if (!force && Date.now() - last < every) return null;
    try {
      await this.db?.persist?.();
      const { invoke } = await import('@tauri-apps/api/core');
      const p = await invoke<string>('backup_to', { dest, keep: +this.settings.backup_keep || 10 });
      await this.saveSetting('backup_last', new Date().toISOString());
      if (force) this.toast(t('Copia salvata in {p}', { p }), 'ok');
      return p;
    } catch (e) {
      this.toast(t('Copia automatica non riuscita: {e}', { e: String(e) }), 'bad');
      return null;
    }
  }

  async reload() {
    const s = await loadAll(this.db!);
    this.accounts = s.accounts; this.tx = s.tx; this.aliases = s.aliases; this.instruments = s.instruments;
    this.imports = s.imports; this.profiles = s.profiles; this.settings = s.settings;
    this.splits = await loadSplits(this.db!);
  }

  async saveSetting(key: string, value: string) {
    await setSetting(this.db!, key, value);
    await this.db!.persist?.();
    this.settings = { ...this.settings, [key]: value };
  }

  /** Strumenti con operazioni: tutti (per lo storico) e quelli ancora in portafoglio (per le quotazioni). */
  symbols() {
    const aliasInst = new Map(this.aliases.map((a) => [a.alias, a.instrument_id]));
    const qty = new Map<number, number>();
    for (const t of this.tx) {
      if ((t.kind !== 'buy' && t.kind !== 'sell') || !t.alias) continue;
      const id = aliasInst.get(t.alias);
      if (id) qty.set(id, (qty.get(id) || 0) + (t.kind === 'buy' ? t.quantity || 0 : -(t.quantity || 0)));
    }
    const all: Instrument[] = [], open: Instrument[] = [];
    for (const i of this.instruments) {
      if (!qty.has(i.id)) continue;
      all.push(i);
      if ((qty.get(i.id) || 0) > 1e-6) open.push(i);
    }
    return { all, open };
  }

  async refreshMarket(force: boolean, includeHistory = false) {
    if (!this.db || this.marketBusy) return;
    this.marketBusy = true;
    try {
      if (force) invalidateQuotes();
      const { all, open } = this.symbols();
      const quotes: Record<string, Quote> = { ...this.quotes };
      await Promise.all(open.map(async (i) => { quotes[i.symbol] = await getQuote(this.db!, i, this.preferExchange); }));
      const fx = new Set<string>(['EURUSD=X']);
      for (const i of all) { const c = quotes[i.symbol]?.currency || i.currency; if (c && c !== 'EUR') fx.add(fxSymbol(c)); }
      await Promise.all([...fx].map(async (s) => { quotes[s] = await getQuote(this.db!, { symbol: s, isin: null, type: 'FX' }, false); }));
      this.quotes = quotes;
      if (includeHistory || force || Object.keys(this.history).length === 0) {
        const hist: Record<string, Series> = { ...this.history }, cur = { ...this.histCurrency };
        let err: string | undefined;
        await Promise.all([...all.map((i) => i.symbol), ...fx].map(async (s) => {
          const h = await getHistory(this.db!, s, force);
          hist[s] = h.series; if (h.currency) cur[s] = h.currency; if (h.error && !h.series.length) err = h.error;
        }));
        this.history = hist; this.histCurrency = cur;
        this.splits = await loadSplits(this.db!);
        if (err) this.marketError = err;
      }
      const bad = open.filter((i) => quotes[i.symbol]?.source === 'cache');
      this.marketError = bad.length && bad.length === open.length ? quotes[bad[0].symbol]?.error || t('rete non raggiungibile') : null;
      this.lastUpdate = Date.now();
      this.checkAlerts().catch(() => {});
    } finally {
      this.marketBusy = false;
    }
  }

  /** Avvisi di Windows: soglie di prezzo, forte variazione del giorno, promemoria del versamento. Ognuno al massimo una volta al giorno. */
  async checkAlerts() {
    if (!isTauri() || this.settings.alerts_on !== '1') return;
    type A = { symbol: string; op: 'above' | 'below'; price: number };
    let list: A[] = [], fired: Record<string, string> = {};
    try { list = JSON.parse(this.settings.alerts || '[]'); fired = JSON.parse(this.settings.alerts_fired || '{}'); } catch { /* */ }
    const day = new Date().toISOString().slice(0, 10);
    const out: [string, string, string][] = [];
    for (const a of list) {
      const q = this.quotes[a.symbol];
      if (!q?.price) continue;
      const hit = a.op === 'above' ? q.price >= a.price : q.price <= a.price;
      const id = `p:${a.symbol}:${a.op}:${a.price}`;
      if (hit && fired[id] !== day) out.push([id, a.op === 'above' ? t('{s} ha superato {p}', { s: a.symbol, p: String(a.price) }) : t('{s} è sceso sotto {p}', { s: a.symbol, p: String(a.price) }), t('Prezzo attuale: {p}', { p: q.price.toFixed(2) })]);
    }
    const move = +this.settings.alert_move || 0;
    const r = this.result;
    if (move > 0 && Math.abs(r.dayPct) >= move && fired['move'] !== day)
      out.push(['move', t('Portafoglio {x} oggi', { x: (r.dayPct > 0 ? '+' : '') + r.dayPct.toFixed(2) + '%' }), t('Variazione oltre la soglia del {x}%', { x: String(move) })]);
    const pacDay = +this.settings.alert_pac_day || 0;
    if (pacDay > 0 && new Date().getDate() === pacDay && fired['pac'] !== day)
      out.push(['pac', t('Promemoria: è il giorno del versamento'), t('Apri Marea e usa “Investi un importo” per sapere quanto comprare.')]);
    if (!out.length) return;
    const n = await import('@tauri-apps/plugin-notification');
    let ok = await n.isPermissionGranted();
    if (!ok) ok = (await n.requestPermission()) === 'granted';
    if (!ok) return;
    for (const [id, title, body] of out) { n.sendNotification({ title, body }); fired[id] = day; }
    await this.saveSetting('alerts_fired', JSON.stringify(fired));
  }

  /** Titoli con operazioni ma senza collegamento a una borsa. */
  unlinkedAliases(): string[] {
    const linked = new Set(this.aliases.filter((a) => a.instrument_id).map((a) => a.alias));
    return [...new Set(this.tx.filter((t) => t.alias && (t.kind === 'buy' || t.kind === 'sell') && !linked.has(t.alias)).map((t) => t.alias!))];
  }

  /** Cerca e verifica sui prezzi il titolo di ogni nome non collegato. */
  async recognizeAll(): Promise<Suggestion[]> {
    if (this.recognizing) return this.suggestions;
    this.recognizing = true;
    try {
      const { recognize } = await import('../market/recognize');
      const prefer = [...new Set(this.instruments.map((i) => (i.symbol.includes('.') ? i.symbol.slice(i.symbol.lastIndexOf('.')) : '')).filter(Boolean))];
      if (!prefer.length) prefer.push('.MI');
      const out: Suggestion[] = [];
      for (const alias of this.unlinkedAliases()) {
        const s = await recognize(alias, this.tx.filter((t) => t.alias === alias), prefer);
        if (s) out.push(s);
      }
      this.suggestions = out;
      return out;
    } finally { this.recognizing = false; }
  }

  async acceptSuggestions(list: Suggestion[]) {
    for (const s of list) {
      await linkAlias(this.db!, s.alias, { symbol: s.symbol, name: s.name, isin: s.isin, fund_currency: s.fund, type: s.type, exchange: null });
    }
    const done = new Set(list.map((s) => s.alias));
    this.suggestions = this.suggestions.filter((s) => !done.has(s.alias));
    await this.reload();
    await this.refreshMarket(true);
  }

  /** Storico di simboli usati solo per i confronti (non in portafoglio). */
  async loadExtraHistory(symbols: string[]) {
    const missing = symbols.filter((s) => !this.history[s]?.length);
    if (!missing.length || !this.db) return;
    const hist = { ...this.history };
    await Promise.all(missing.map(async (s) => { const h = await getHistory(this.db!, s, false); hist[s] = h.series; }));
    this.history = hist;
  }

  /** Controlla su GitHub se esiste una versione più recente. manual=true: avvisa anche se sei aggiornato. */
  async checkUpdate(manual = false): Promise<'newer' | 'latest' | 'error'> {
    if (!isTauri()) { if (manual) this.toast(t('Il controllo degli aggiornamenti funziona nell’app desktop.')); return 'error'; }
    try {
      const { getJson } = await import('../market/http');
      // anche le beta (prerelease): /releases/latest le esclude, quindi leggo l'elenco
      type Rel = { tag_name: string; html_url: string; body?: string; draft: boolean; prerelease: boolean; assets?: { name: string; browser_download_url: string }[] };
      const list = await getJson<Rel[]>(`https://api.github.com/repos/${RELEASES_REPO}/releases?per_page=20`);
      const stableOnly = !this.betaUpdates;
      const r = list.filter((x) => !x.draft && (!stableOnly || !x.prerelease)).sort((a, b) => compareVersions(b.tag_name, a.tag_name))[0];
      if (!r) { if (manual) this.toast(t('Hai già l’ultima versione ({v}).', { v: this.version }), 'ok'); return 'latest'; }
      const v = r.tag_name.replace(/^v/, '');
      if (!newerVersion(v, this.version)) { if (manual) this.toast(t('Hai già l’ultima versione ({v}).', { v: this.version }), 'ok'); return 'latest'; }
      const ua = navigator.userAgent;
      const pick = (re: RegExp) => r.assets?.find((a) => re.test(a.name))?.browser_download_url || null;
      const asset = /Windows/.test(ua) ? pick(/setup\.exe$/i) : /Mac/.test(ua) ? pick(/\.dmg$/i) : pick(/\.AppImage$/i);
      this.update = { version: v, url: r.html_url, notes: (r.body || '').slice(0, 4000), asset };
      if (manual || this.settings.update_dismissed !== v) this.updateOpen = true;
      return 'newer';
    } catch {
      if (manual) this.toast(t('Impossibile controllare gli aggiornamenti adesso.'), 'bad');
      return 'error';
    }
  }
}

export const app = new AppState();
