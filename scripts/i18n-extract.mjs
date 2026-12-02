import fs from 'node:fs';
import path from 'node:path';
const keys = new Set();
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
  const p = path.join(d, e.name);
  if (e.isDirectory()) walk(p); else if (/\.(svelte|ts)$/.test(p)) {
    const s = fs.readFileSync(p, 'utf8');
    for (const m of s.matchAll(/\btk?\(\s*(['"])((?:\\.|(?!\1).)*)\1/g)) keys.add(m[2].replace(/\\(['"\\])/g, '$1'));
  }
});
walk('src');
const out = [...keys].filter((k) => /[A-Za-zÀ-ÿ]/.test(k)).sort();
fs.writeFileSync(process.argv[2] || '/dev/stdout', JSON.stringify(out, null, 1));
