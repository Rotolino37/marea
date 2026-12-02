// Pacchetto del server: interfaccia web (vite, modalità server) + server Node in un solo file.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, mkdirSync, writeFileSync, copyFileSync } from 'node:fs';

const out = 'server-dist';
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--mode', 'server', '--outDir', `${out}/public`, '--emptyOutDir'], { stdio: 'inherit' });
await build({
  entryPoints: ['server/main.ts'], bundle: true, platform: 'node', target: 'node20', format: 'esm',
  outfile: `${out}/server.mjs`, define: { __MAREA_VERSION__: JSON.stringify(version) }, legalComments: 'none',
  banner: { js: '// Marea server ' + version + ' - https://github.com/Rotolino37/marea (MIT)' },
});
writeFileSync(`${out}/package.json`, JSON.stringify({ name: 'marea-server', version, private: true, type: 'module', engines: { node: '>=20' } }, null, 1) + '\n');
copyFileSync('LICENSE', `${out}/LICENSE`);
console.log(`server-dist pronto (${version})`);
