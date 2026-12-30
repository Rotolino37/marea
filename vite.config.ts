import { defineConfig, type Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';

const host = process.env.TAURI_DEV_HOST;

function bergamot(): Plugin {
  const src = 'node_modules/@browsermt/bergamot-translator/worker';
  const files = ['translator-worker.js', 'bergamot-translator-worker.js', 'bergamot-translator-worker.wasm'];
  return {
    name: 'bergamot-worker',
    buildStart() {
      mkdirSync('public/bergamot', { recursive: true });
      for (const f of files) copyFileSync(`${src}/${f}`, `public/bergamot/${f}`);
    },
  };
}

export default defineConfig({
  plugins: [bergamot(), svelte()],
  define: { __APP_VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json', 'utf8')).version) },
  clearScreen: false,
  server: { port: 1420, strictPort: true, host: host || false },
  envPrefix: ['VITE_', 'TAURI_ENV_'],
  build: { target: 'es2022', chunkSizeWarningLimit: 1600, rollupOptions: { output: { manualChunks: { charts: ['lightweight-charts'], palette: ['bits-ui'] } } } },
  optimizeDeps: { exclude: ['sql.js'] },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
} as any);
