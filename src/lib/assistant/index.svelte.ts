import { loadPlan, planAll } from '../core/planParams';
import type { Ranked } from '../core/newsrank';
import { i18n, t } from '../i18n/index.svelte';
import { isLive } from '../platform';
import { app } from '../stores/app.svelte';
import { forecastContext, live, mentioned, newsContext, portfolioContext, qualityContext, relevantNews, riskContext, type Block } from './facts';
import { kb } from './kb';
import { classify, methodCheck, splitActions, systemPrompt, workOrder, type MethodIssue, type Task } from './prompt';
import { AiError, chat, listModels, providerById, type Connection, type Turn } from './providers';

export type Share = 'none' | 'weights' | 'full';
export interface Message {
  id: number; role: 'user' | 'assistant'; text: string; via?: 'guide' | 'model'; title?: string; block?: Block | null; news?: Ranked[]; actions?: string[]; related?: { id: string; title: string }[]; issues?: MethodIssue[]; error?: boolean; model?: string;
}

let seq = 0;

class Assistant {
  open = $state(false);
  busy = $state(false);
  phase = $state<'' | 'reading' | 'thinking'>('');
  messages = $state<Message[]>([]);
  draft = $state('');
  private ctl: AbortController | null = null;

  get providerId() { return app.settings.ai_provider || ''; }
  get provider() { return providerById(this.providerId); }
  get keys(): Record<string, string> { try { return JSON.parse(app.settings.ai_keys || '{}'); } catch { return {}; } }
  get models(): Record<string, string> { try { return JSON.parse(app.settings.ai_models || '{}'); } catch { return {}; } }
  get bases(): Record<string, string> { try { return JSON.parse(app.settings.ai_bases || '{}'); } catch { return {}; } }
  get model() { return this.models[this.providerId] || ''; }
  get share(): Share { const s = app.settings.ai_share; return s === 'none' || s === 'full' ? s : 'weights'; }
  get depth(): 'plain' | 'technical' { return app.settings.ai_depth === 'technical' ? 'technical' : 'plain'; }
  get useNews() { return app.settings.ai_news !== '0'; }
  get enabled() { return app.settings.ai_on !== '0'; }
  get connected() { const p = this.provider; return isLive() && !!p && this.enabled && !!this.model && (!!p.local || !!this.keys[p.id]); }

  private connection(): Connection { const p = this.provider!; return { provider: p, key: this.keys[p.id] || '', model: this.model, base: this.bases[p.id] || p.base }; }

  async connect(id: string, key: string, base: string): Promise<string[]> {
    const p = providerById(id)!;
    const k = key.trim() || this.keys[id] || '', b = base.trim() || p.base;
    if (!b) throw new AiError(t('Indica l’indirizzo del servizio.'));
    if (!p.local && !k) throw new AiError(t('Incolla la chiave API.'));
    const list = await listModels({ provider: p, key: k, base: b });
    await app.saveSetting('ai_provider', id);
    await app.saveSetting('ai_keys', JSON.stringify({ ...this.keys, [id]: k }));
    if (b !== p.base) await app.saveSetting('ai_bases', JSON.stringify({ ...this.bases, [id]: b }));
    if (!this.models[id] && list.length) await this.setModel(id, preferred(list));
    return list;
  }
  setModel(id: string, model: string) { return app.saveSetting('ai_models', JSON.stringify({ ...this.models, [id]: model.trim() })); }
  async disconnect(id: string) {
    const { [id]: _, ...keys } = this.keys;
    await app.saveSetting('ai_keys', JSON.stringify(keys));
    if (this.providerId === id) await app.saveSetting('ai_provider', '');
  }

  show(question?: string) { this.open = true; if (question) this.ask(question); }
  toggle() { this.open = !this.open; }
  clear() { this.stop(); this.messages = []; }
  stop() { this.ctl?.abort(); this.ctl = null; }

  private push(m: Omit<Message, 'id'>): Message { this.messages = [...this.messages, { id: ++seq, ...m }]; return this.messages[this.messages.length - 1]; }
  private patch(id: number, p: Partial<Message>) { this.messages = this.messages.map((m) => (m.id === id ? { ...m, ...p } : m)); }

  async ask(raw: string) {
    const q = raw.trim();
    if (!q || this.busy) return;
    this.draft = '';
    this.push({ role: 'user', text: q });
    this.busy = true;
    this.phase = 'reading';
    try { if (this.connected) await this.fromModel(q); else await this.fromGuide(q); }
    finally { this.busy = false; this.phase = ''; }
  }

  async article(id: string) {
    if (this.busy) return;
    const a = (await kb()).byId.get(id);
    if (!a) return;
    this.push({ role: 'user', text: a.title });
    this.busy = true;
    try { await this.say(id, a.title); } finally { this.busy = false; }
  }

  private async say(id: string, q: string, others: { id: string; title: string }[] = []) {
    const base = await kb();
    const a = base.byId.get(id)!;
    const block = a.live ? await live(a.live, q).catch(() => null) : null;
    const related = [...(a.see || []).map((s) => base.byId.get(s)!).map((x) => ({ id: x.id, title: x.title })), ...others].filter((x, i, l) => x.id !== id && l.findIndex((y) => y.id === x.id) === i).slice(0, 3);
    this.push({ role: 'assistant', via: 'guide', title: a.title, text: a.body, block, news: block?.news, actions: a.open ? [a.open] : [], related });
  }

  private async fromGuide(q: string) {
    const hits = (await kb()).find(q, 4);
    const own = mentioned(q);
    if (own.length && (!hits.length || hits[0].score < 12)) {
      const p = own[0], task = classify(q);
      const block = await live(task === 'forecast' ? 'forecast' : task === 'news' ? 'news' : 'positions', q).catch(() => null);
      if (task !== 'forecast' && task !== 'news' && block) block.rows = block.rows.filter((r) => own.some((o) => r.label === o.name));
      this.push({ role: 'assistant', via: 'guide', title: p.name, text: '', block, news: block?.news, actions: [`asset/${p.key}`], related: hits.slice(0, 3).map((h) => ({ id: h.article.id, title: h.article.title })) });
      return;
    }
    if (!hits.length) {
      this.push({ role: 'assistant', via: 'guide', text: t('Non trovo una voce della guida su questo. Prova con altre parole, oppure collega un modello AI per domande libere.'), actions: ['guide', 'settings'] });
      return;
    }
    await this.say(hits[0].article.id, q, hits.slice(1).filter((h) => h.score > hits[0].score * 0.45).map((h) => ({ id: h.article.id, title: h.article.title })));
  }

  private async context(q: string, task: Task): Promise<{ text: string; news: Ranked[] }> {
    const own = mentioned(q);
    const focus = own.length ? own : app.result.positions.slice(0, 2);
    const wantNews = this.useNews && task !== 'app' && task !== 'modeling';
    const [guide, news] = await Promise.all([kb().then((k) => k.find(q, task === 'app' ? 6 : 3)), wantNews ? relevantNews(q, task === 'news' ? 16 : 6).catch(() => []) : Promise.resolve([])]);
    const out: string[] = [];
    const add = (tag: string, v: unknown) => { if (v == null || (Array.isArray(v) && !v.length)) return; out.push(`<${tag}>\n${(typeof v === 'string' ? v : JSON.stringify(v)).replace(/<\/?(context|portfolio|risk|forecast_lab|news|app_guide|plan|quality)\b/gi, '‹')}\n</${tag}>`); };
    add('now', new Date().toISOString().slice(0, 16));
    add('screen', app.route.name);
    if (this.share !== 'none') {
      add('portfolio', portfolioContext(this.share));
      if (task !== 'app' && task !== 'plan') add('risk', riskContext(focus));
      if (task === 'forecast' || task === 'modeling') add('forecast_lab', forecastContext(focus));
      add('quality', qualityContext());
      if (task === 'plan' && this.share === 'full') add('plan', planContext());
    }
    add('news', newsContext(news));
    add('app_guide', guide.map((h) => ({ title: h.article.title, text: h.article.body, route: h.article.open ?? null })));
    return { text: out.join('\n'), news };
  }

  private async fromModel(q: string) {
    const task = classify(q);
    const { text, news } = await this.context(q, task);
    const history: Turn[] = this.messages.slice(0, -1).filter((m) => m.text && !m.error).slice(-8).map((m) => ({ role: m.role, content: m.text.slice(0, 6000) }));
    while (history.length && history[0].role === 'assistant') history.shift();
    const turns = [...history, { role: 'user' as const, content: `<context>\n${text}\n</context>\n\n${workOrder(task)}\n\nQuestion: ${q}` }].reduce<Turn[]>((a, x) => {
      const last = a[a.length - 1];
      if (last?.role === x.role) last.content += '\n\n' + x.content; else a.push({ ...x });
      return a;
    }, []);
    const ctl = (this.ctl = new AbortController());
    this.phase = 'thinking';
    const m = this.push({ role: 'assistant', via: 'model', text: '', model: this.model });
    let acc = '';
    try {
      const full = await chat(this.connection(), systemPrompt({ lang: i18n.lang, depth: this.depth, share: this.share, version: app.version }), turns, (d) => { acc += d; this.patch(m.id, { text: splitActions(acc).body }); }, ctl.signal);
      const parts = splitActions(full), actions = parts.actions;
      const body = parts.body.replace(/\s?\[n(\d+)\]/g, (s, n) => (news[+n - 1] ? s : ''));
      const cited = [...new Set([...body.matchAll(/\[n(\d+)\]/g)].map((x) => +x[1] - 1))].filter((i) => news[i]);
      this.patch(m.id, { text: body, actions, issues: methodCheck(full), news: cited.map((i) => news[i]) });
      if (ctl.signal.aborted && !body) this.messages = this.messages.filter((x) => x.id !== m.id);
    } catch (e) {
      const hits = (await kb()).find(q, 3);
      this.patch(m.id, { text: acc || ((e as Error).message || String(e)), error: !acc, related: hits.map((h) => ({ id: h.article.id, title: h.article.title })), actions: acc ? [] : ['settings'] });
    } finally { if (this.ctl === ctl) this.ctl = null; }
  }
}

function planContext() {
  const { p } = loadPlan(app.settings.plan);
  const x = planAll(p, app.result, app.taxRate);
  return { start: x.input.start, monthly: x.input.monthly, age: p.age, spending_monthly: p.spend, target_age: p.targetAge, returns_pct: p.returns, inflation_pct: p.inflation, withdrawal_pct: p.withdrawal,
    capital_needed_at_target: Math.round(x.need), progress_pct: Math.round(x.progress), independence_age: x.scen.map((s) => ({ return_pct: s.rate, age: s.fireAge })), savings_plan: x.pac.filter((r) => r.year % 5 === 0).map((r) => ({ year: r.year, capital: Math.round(r.capital), contributed: Math.round(r.contributed), net: Math.round(r.net), today_money: Math.round(r.real) })) };
}

export function preferred(list: string[]): string {
  const rank = [/^claude-sonnet/i, /^claude-opus/i, /^gpt-\d+(\.\d+)?$/i, /^gemini-[\d.]+-pro/i, /^gemini-[\d.]+-flash$/i, /^mistral-large-latest/i, /^deepseek-chat/i, /^grok-\d+/i, /llama.*70b.*(instruct|versatile)/i];
  for (const re of rank) { const m = list.filter((x) => re.test(x)).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))[0]; if (m) return m; }
  return list[0];
}

export const assistant = new Assistant();
