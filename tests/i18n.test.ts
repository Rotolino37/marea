import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { dictionaries, i18n, t } from '../src/lib/i18n/index.svelte';

function keys(): Set<string> {
  const out = new Set<string>();
  const walk = (d: string) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(svelte|ts)$/.test(p)) for (const m of fs.readFileSync(p, 'utf8').matchAll(/\btk?\(\s*(['"])((?:\\.|(?!\1).)*)\1/g)) out.add(m[2].replace(/\\(['"\\])/g, '$1'));
  });
  walk('src');
  return new Set([...out].filter((k) => /[A-Za-zÀ-ÿ]/.test(k)));
}
const ph = (s: string) => [...new Set(s.match(/\{\w+\}/g) || [])].sort().join();

describe('traduzioni', () => {
  const all = keys();
  for (const lang of ['en', 'fr', 'de', 'es'] as const) {
    it(`${lang}: ogni frase è tradotta, con gli stessi segnaposto`, () => {
      const d = dictionaries[lang];
      const missing = [...all].filter((k) => !(k in d));
      expect(missing).toEqual([]);
      const wrong = [...all].filter((k) => ph(k) !== ph(d[k]));
      expect(wrong).toEqual([]);
    });
  }
  it('interpolazione e cambio lingua', () => {
    i18n.set('de');
    expect(t('Importa {n} movimenti', { n: 3 })).toBe('3 Umsätze importieren');
    i18n.set('it');
    expect(t('Importa {n} movimenti', { n: 3 })).toBe('Importa 3 movimenti');
  });
});
