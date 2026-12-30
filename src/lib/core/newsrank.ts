import { norm } from './parse';

export interface Story { id: string; title: string; link: string; source: string; sourceId: string; lang: string; date: number; summary: string }
export type Topic = 'rates' | 'inflation' | 'earnings' | 'deals' | 'trade' | 'energy' | 'geopolitics' | 'jobs' | 'regulation' | 'ai';
export interface Subject { key: string; label: string; weight: number; terms: string[]; themes: string[]; kind: 'position' | 'holding' | 'watch' }
export interface Hit { key: string; label: string; kind: Subject['kind']; via: string }
export interface Ranked { story: Story; score: number; hits: Hit[]; topics: Topic[]; others: { source: string; link: string }[]; tone: number }

const TOPICS: Record<Topic, RegExp> = {
  rates: /\b(fed|fomc|bce|ecb|ezb|boe|boj|powell|lagarde|central bank|banc[ah]e? central[ei]|zentralbank|interest rates?|rate (cut|hike)s?|tass[io]|taglio dei tassi|leitzins|zinsen|taux|tipos de interes|bond yields?|rendiment[io])\b/,
  inflation: /\b(inflation|inflazione|inflacion|cpi|ppi|consumer prices|prezzi al consumo|verbraucherpreise|prix a la consommation|pce)\b/,
  earnings: /\b(earnings|quarterly|results|profit(s| warning)?|revenue|guidance|utili|trimestral[ei]|ricavi|conti|gewinn|umsatz|quartal|benefices?|resultats|chiffre d affaires|beneficios?|resultados|ingresos)\b/,
  deals: /\b(merger|acquisition|takeover|buyout|bid|ipo|opa|fusione|acquisizione|ubernahme|fusion|rachat|adquisicion|spin off)\b/,
  trade: /\b(tariffs?|dazi|zolle|droits de douane|aranceles|trade (war|deal)|export controls?|sanctions?|sanzioni|sanktionen)\b/,
  energy: /\b(oil|crude|brent|opec|petrolio|greggio|gas|erdol|petrole|petroleo|electricity|energia|energie)\b/,
  geopolitics: /\b(war|guerra|krieg|guerre|conflict|ceasefire|missile|invasion|elections?|elezioni|wahl|elecciones)\b/,
  jobs: /\b(payrolls?|unemployment|jobless|occupazione|disoccupazione|arbeitsmarkt|arbeitslos\w*|chomage|empleo|paro|layoffs?|licenziamenti)\b/,
  regulation: /\b(antitrust|regulator|sec|consob|bafin|amf|esma|lawsuit|fine|multa|causa|kartellamt|klage|amende|probe|indagine)\b/,
  ai: /\b(artificial intelligence|intelligenza artificiale|kunstliche intelligenz|intelligence artificielle|inteligencia artificial|ai|ia|ki|chips?|semiconductors?|semiconduttori|halbleiter|data cent(er|re)s?)\b/,
};
const PLUS = /\b(surge[sd]?|jump(s|ed)?|rall(y|ies|ied)|gain(s|ed)?|rise[sn]?|rose|record high|beat(s)?|upgrade[ds]?|soar(s|ed)?|balza|sale|salgono|rialz[oi]|guadagna\w*|cresc\w+|steigt|steigen|gewinnt|rekordhoch|bondit|hausse|progresse\w*|sube\w*|gana\w*|maximos?)\b/g;
const MINUS = /\b(fall(s|en)?|fell|drop(s|ped)?|slump(s|ed)?|plunge[sd]?|slide[s]?|tumble[sd]?|loss(es)?|miss(es|ed)?|downgrade[ds]?|crash|cut(s)? forecast|crolla\w*|cala\w*|scende\w*|ribass[oi]|perd\w+|fallt|fallen|sinkt|verlust\w*|einbruch|chute\w*|baisse\w*|recul\w*|cae\w*|baja\w*|perdidas?|desploma\w*)\b/g;

const THEMES: Record<string, RegExp> = {
  usa: /\b(wall street|s p 500|nasdaq|dow jones|us stocks|usa|stati uniti|etats unis|estados unidos|u s economy|american economy)\b/,
  europe: /\b(stoxx|euro zone|eurozone|eurozona|europe(an)?|europa|dax|cac 40|ftse mib|borse europee|bolsas europeas)\b/,
  emerging: /\b(emerging markets?|mercati emergenti|schwellenlander|marches emergents|mercados emergentes|china|cina|chine|india|indien|inde|brazil|brasile|taiwan)\b/,
  japan: /\b(japan|giappone|japon|nikkei|topix|yen)\b/,
  world: /\b(global stocks|world stocks|azionario globale|mercati globali|global markets|weltborsen|marches mondiaux|bolsas mundiales)\b/,
  bonds: /\b(bonds?|treasur(y|ies)|bund|btp|spread|obbligazion\w+|anleihen|obligations?|bonos?)\b/,
  gold: /\b(gold|oro|goldpreis|l or)\b/, commodity: /\b(commodit\w+|materie prime|rohstoffe|matieres premieres|materias primas|copper|rame)\b/,
  semiconductor: /\b(semiconductors?|semiconduttori|halbleiter|semi conducteurs|semiconductores|chipmakers?|nvidia|tsmc|asml)\b/,
  ai: TOPICS.ai, bank: /\b(banks?|banche|banken|banques|bancos)\b/, energy: TOPICS.energy,
  health: /\b(pharma\w*|farmaceutic\w*|health ?care|biotech|sanita)\b/, defence: /\b(defen[cs]e|difesa|rustung|defensa|rearm\w*)\b/,
};
const THEME_OF: [RegExp, string[]][] = [
  [/\b(s p 500|usa|nasdaq|north america)\b/, ['usa']], [/\b(europe|stoxx|emu|euro stoxx|ftse mib|germany|italy|france)\b/, ['europe']],
  [/\b(emerging|china|india|em imi)\b/, ['emerging']], [/\bjapan|topix|nikkei\b/, ['japan']], [/\b(world|acwi|all world|developed|global)\b/, ['world', 'usa']],
  [/\b(bond|treasury|aggregate|government|corporate|btp)\b/, ['bonds']], [/\bgold\b/, ['gold']], [/\bcommodit/, ['commodity', 'energy']],
  [/\bsemiconductor/, ['semiconductor', 'ai']], [/\b(artificial intelligence|automation|robotics|technology)\b/, ['ai', 'semiconductor']], [/\bbank/, ['bank']],
  [/\b(energy|oil)\b/, ['energy']], [/\b(health|pharma|biotech)/, ['health']], [/\bdefen[cs]e\b/, ['defence']],
];

const STOP = new Set(['ucits', 'etf', 'inc', 'corp', 'co', 'plc', 'spa', 'ag', 'sa', 'nv', 'se', 'the', 'group', 'holding', 'holdings', 'class', 'acc', 'dist', 'ltd', 'limited', 'company', 'corporation', 'adr', 'ord', 'platforms', 'technologies', 'technology']);
const AMBIGUOUS = new Set(['visa', 'target', 'gap', 'block', 'shell', 'apple', 'meta', 'intel', 'oracle', 'ford', 'amazon', 'general', 'american', 'united', 'national', 'bank', 'first', 'global', 'world', 'core', 'prime']);

export function termsFor(name: string, symbol?: string | null): string[] {
  const words = norm(name).split(' ').filter((w) => w && !STOP.has(w) && !/^[a-z]$/.test(w));
  const out: string[] = [];
  if (words.length >= 2) out.push(words.slice(0, 2).join(' '));
  if (words[0]?.length >= 4 && (!AMBIGUOUS.has(words[0]) || words.length === 1)) out.push(words[0]);
  if (AMBIGUOUS.has(words[0]) && ['apple', 'meta', 'intel', 'oracle', 'amazon', 'visa'].includes(words[0])) out.push(words[0]);
  const base = (symbol || '').split('.')[0].toLowerCase();
  if (/^[a-z]{4,5}$/.test(base)) out.push(base);
  return [...new Set(out)];
}

export const themesFor = (name: string) => [...new Set(THEME_OF.filter(([re]) => re.test(norm(name))).flatMap(([, t]) => t))];

const WEIGHT: Record<string, number> = { reuters: 1.15, bloomberg: 1.15, ft: 1.12, wsj: 1.1, economist: 1.05, sole24: 1.08, cnbc: 1, marketwatch: 0.95, yahoo: 0.9 };
const shingles = (s: string) => new Set(norm(s).split(' ').filter((w) => w.length > 3));
function similar(a: Set<string>, b: Set<string>): boolean {
  if (a.size < 3 || b.size < 3) return false;
  let n = 0;
  for (const w of a) if (b.has(w)) n++;
  return n / (a.size + b.size - n) >= 0.5;
}

export interface RankOptions { now?: number; halfLifeHours?: number; maxAgeDays?: number; query?: string; limit?: number; onlyRelevant?: boolean }

export function rankNews(stories: Story[], subjects: Subject[], opts: RankOptions = {}): Ranked[] {
  const now = opts.now ?? Date.now(), half = (opts.halfLifeHours ?? 18) * 3600_000, maxAge = (opts.maxAgeDays ?? 4) * 864e5;
  const ask = [...new Set(norm(opts.query || '').split(' ').filter((w) => w.length > 3))];
  const book = subjects.map((s) => ({ s, re: s.terms.length ? new RegExp(`\\b(${s.terms.map((t) => t.replace(/[^a-z0-9 ]/g, '')).filter(Boolean).join('|')})\\b`) : null }));
  const scored: (Ranked & { key: Set<string> })[] = [];
  for (const story of stories) {
    const age = now - story.date;
    if (age > maxAge || age < -3600_000) continue;
    const title = norm(story.title), body = norm(story.summary);
    const hits: Hit[] = [];
    let relevance = 0;
    for (const { s, re } of book) {
      const direct = re?.exec(title)?.[1], inBody = direct ? null : re?.exec(body)?.[1];
      if (direct || inBody) { hits.push({ key: s.key, label: s.label, kind: s.kind, via: (direct || inBody)! }); relevance += (direct ? 3 : 1.4) * (0.35 + s.weight) * (s.kind === 'holding' ? 0.8 : 1); continue; }
      const theme = s.themes.find((th) => THEMES[th]?.test(title)) ?? null;
      if (theme) { hits.push({ key: s.key, label: s.label, kind: s.kind, via: theme }); relevance += 0.9 * (0.2 + s.weight); }
    }
    const topics = (Object.keys(TOPICS) as Topic[]).filter((k) => TOPICS[k].test(title));
    if (topics.some((x) => x === 'rates' || x === 'inflation' || x === 'trade')) relevance += 0.35;
    const text = `${title} ${body}`;
    const matched = ask.filter((w) => text.includes(w)).length;
    if (ask.length) relevance += (matched / ask.length) * 4;
    if (opts.onlyRelevant && !hits.length && !matched) continue;
    const score = (0.15 + relevance) * Math.pow(0.5, Math.max(0, age) / half) * (WEIGHT[story.sourceId] ?? 1);
    const tone = Math.max(-1, Math.min(1, ((title.match(PLUS)?.length ?? 0) - (title.match(MINUS)?.length ?? 0)) / 2));
    scored.push({ story, score, hits, topics, others: [], tone, key: shingles(story.title) });
  }
  scored.sort((a, b) => b.score - a.score);
  const out: (Ranked & { key: Set<string> })[] = [];
  for (const x of scored) {
    const twin = out.find((y) => similar(x.key, y.key));
    if (twin) { if (twin.story.sourceId !== x.story.sourceId && !twin.others.some((o) => o.source === x.story.source)) { twin.others.push({ source: x.story.source, link: x.story.link }); twin.score *= 1.12; } continue; }
    out.push(x);
  }
  return out.sort((a, b) => b.score - a.score).slice(0, opts.limit ?? 60).map(({ key: _, ...r }) => r);
}
