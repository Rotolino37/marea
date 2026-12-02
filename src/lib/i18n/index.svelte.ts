// Traduzioni. Le chiavi sono le frasi italiane: l'italiano non ha dizionario, le altre lingue sì.
import de from './de.json';
import en from './en.json';
import es from './es.json';
import fr from './fr.json';

export type Lang = 'it' | 'en' | 'fr' | 'de' | 'es';
export const LANGS: { id: Lang; name: string; locale: string }[] = [
  { id: 'it', name: 'Italiano', locale: 'it-IT' },
  { id: 'en', name: 'English', locale: 'en-GB' },
  { id: 'fr', name: 'Français', locale: 'fr-FR' },
  { id: 'de', name: 'Deutsch', locale: 'de-DE' },
  { id: 'es', name: 'Español', locale: 'es-ES' },
];
const DICTS: Record<Lang, Record<string, string>> = { it: {}, en, fr, de, es };
const KEY = 'marea-lang';

/** Lingua del sistema (su Windows la WebView riporta la lingua dell'interfaccia); inglese se non supportata. */
export function systemLang(): Lang {
  const list = typeof navigator !== 'undefined' ? [...(navigator.languages || []), navigator.language] : [];
  for (const l of list) {
    const c = (l || '').slice(0, 2).toLowerCase() as Lang;
    if (c in DICTS) return c;
  }
  return 'en';
}

function initial(): { lang: Lang; auto: boolean } {
  try {
    const v = localStorage.getItem(KEY);
    if (v && v in DICTS) return { lang: v as Lang, auto: false };
  } catch { /* */ }
  return { lang: systemLang(), auto: true };
}

class I18n {
  lang = $state<Lang>('it');
  auto = $state(true);
  constructor() { const i = initial(); this.lang = i.lang; this.auto = i.auto; this.apply(); }
  get locale() { return LANGS.find((l) => l.id === this.lang)!.locale; }
  /** 'auto' = segui la lingua del sistema */
  set(v: Lang | 'auto') {
    if (v === 'auto') { try { localStorage.removeItem(KEY); } catch { /* */ } this.auto = true; this.lang = systemLang(); }
    else { try { localStorage.setItem(KEY, v); } catch { /* */ } this.auto = false; this.lang = v; }
    this.apply();
  }
  private apply() { if (typeof document !== 'undefined') document.documentElement.lang = this.lang; }
}

export const i18n = new I18n();

export function t(s: string, vars?: Record<string, string | number>): string {
  let out = i18n.lang === 'it' ? s : DICTS[i18n.lang][s] ?? s;
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.split(`{${k}}`).join(String(v));
  return out;
}

/** Per i test: tutte le chiavi tradotte in una lingua. */
export const dictionaries = DICTS;

/** Segna una frase da tradurre senza tradurla subito (per costanti valutate più tardi con t()). */
export const tk = (s: string) => s;
