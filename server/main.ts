// Avvio del server e comandi di manutenzione.
//   node server.mjs                avvia Marea
//   node server.mjs health         controllo di salute (Docker HEALTHCHECK)
//   node server.mjs reset-admin    elimina l'amministratore e rigenera setup.txt (gli utenti restano)
import { createServer as createHttp } from 'node:http';
import { createServer as createHttps, request as httpsRequest } from 'node:https';
import { request as httpRequest } from 'node:http';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, utimesSync, watch, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { X509Certificate } from 'node:crypto';
import { loadConfig, VERSION, type Config } from './config';
import { Store } from './store';
import { App } from './app';
import { setupToken } from './crypto';

const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);

function tlsFiles(cfg: Config): { cert: string; key: string } | null {
  if (cfg.tls === 'off') return null;
  if (cfg.tls === 'files') {
    if (!cfg.tlsCert || !cfg.tlsKey) throw new Error('MAREA_TLS=files richiede MAREA_TLS_CERT e MAREA_TLS_KEY');
    return { cert: cfg.tlsCert, key: cfg.tlsKey };
  }
  const dir = join(cfg.dataDir, 'tls');
  const cert = join(dir, 'cert.pem'), key = join(dir, 'key.pem');
  if (!existsSync(cert) || !existsSync(key)) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const ips = new Set(['127.0.0.1']);
    for (const list of Object.values(networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) ips.add(a.address);
    const extra = (process.env.MAREA_TLS_SAN || '').split(',').map((s) => s.trim()).filter(Boolean);
    const san = ['DNS:localhost', 'DNS:marea', ...[...ips].map((i) => 'IP:' + i), ...extra.map((x) => (/^[\d.]+$|:/.test(x) ? 'IP:' : 'DNS:') + x)];
    execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '825',
      '-keyout', key, '-out', cert, '-subj', '/CN=Marea', '-addext', `subjectAltName=${san.join(',')}`,
      '-addext', 'extendedKeyUsage=serverAuth', '-addext', 'basicConstraints=critical,CA:FALSE'], { stdio: 'ignore' });
    log('certificato autofirmato creato in', dir);
  }
  return { cert, key };
}

async function serve() {
  const cfg = loadConfig();
  const store = new Store(cfg.dataDir, cfg.masterKeyFile);
  store.init();
  const app = new App(cfg, store);
  app.init();
  const tls = tlsFiles(cfg);
  let server: ReturnType<typeof createHttp> | ReturnType<typeof createHttps>;
  if (tls) {
    const opts = () => ({ cert: readFileSync(tls.cert), key: readFileSync(tls.key), minVersion: 'TLSv1.2' as const });
    const hs = createHttps(opts(), (req, res) => app.handle(req, res, true));
    server = hs;
    // certificato rinnovato (per esempio da certbot): ricaricato senza riavvio
    try { watch(tls.cert, () => { try { hs.setSecureContext(opts()); log('certificato ricaricato'); } catch { /* file in scrittura */ } }); } catch { /* */ }
    const fp = new X509Certificate(readFileSync(tls.cert)).fingerprint256;
    log('impronta SHA-256 del certificato:', fp);
  } else server = createHttp((req, res) => app.handle(req, res, false));
  server.headersTimeout = 20_000;
  server.requestTimeout = 120_000;
  server.keepAliveTimeout = 5_000;

  const url = cfg.publicUrl || `${tls ? 'https' : 'http'}://<indirizzo-del-server>:${cfg.port}`;
  const f = store.ensureSetupToken(setupToken, url);
  server.listen(cfg.port, cfg.host, () => {
    log(`Marea ${VERSION} in ascolto su ${tls ? 'https' : 'http'}://${cfg.host}:${cfg.port} (dati in ${cfg.dataDir})`);
    if (cfg.tls === 'off' && !cfg.trustProxy) log('ATTENZIONE: HTTPS disattivato. Usalo solo dietro un proxy HTTPS e imposta MAREA_TRUST_PROXY=1.');
    if (f) log(`Prima configurazione: il codice è nel file ${f}`);
  });

  // segnale di servizio attivo: impedisce la manutenzione da riga di comando mentre gira
  const beat = join(cfg.dataDir, '.running');
  const touch = () => { try { writeFileSync(beat, String(process.pid)); utimesSync(beat, new Date(), new Date()); } catch { /* */ } };
  touch(); setInterval(touch, 20_000).unref();

  // copia giornaliera cifrata
  const tick = () => { const last = Date.parse(store.state.lastBackup || '') || 0; if (store.adminExists && Date.now() - last > 23.5 * 3600_000) { try { log('copia di sicurezza', store.backup()); } catch (e) { console.error('copia non riuscita', e); } } };
  setTimeout(tick, 60_000).unref();
  setInterval(tick, 3600_000).unref();

  const stop = () => { log('arresto'); try { rmSync(beat, { force: true }); } catch { /* */ } server.close(); setTimeout(() => process.exit(0), 2000).unref(); };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

function health() {
  const cfg = loadConfig();
  const opts = { host: '127.0.0.1', port: cfg.port, path: '/api/health', timeout: 4000, rejectUnauthorized: false };
  const req = (cfg.tls === 'off' ? httpRequest : httpsRequest)(opts, (res) => process.exit(res.statusCode === 200 ? 0 : 1));
  req.on('error', () => process.exit(1));
  req.on('timeout', () => process.exit(1));
  req.end();
}

function resetAdmin() {
  const cfg = loadConfig();
  const beat = join(cfg.dataDir, '.running');
  if (existsSync(beat) && Date.now() - statSync(beat).mtimeMs < 60_000) {
    console.error('Marea è in esecuzione: fermala prima (docker compose stop, oppure systemctl stop marea) e ripeti il comando.');
    process.exit(1);
  }
  const store = new Store(cfg.dataDir, cfg.masterKeyFile);
  store.init();
  const before = store.state.users.length;
  store.state.users = store.state.users.filter((u) => u.role !== 'admin');
  store.audit('admin.reset', { detail: 'da riga di comando' });
  store.save();
  const f = store.ensureSetupToken(setupToken, cfg.publicUrl || 'Marea nel browser');
  console.log(`Amministratore eliminato (${before - store.state.users.length}). Utenti e portafogli non sono stati toccati.`);
  console.log(`Avvia di nuovo il servizio e apri Marea: il nuovo codice è in ${f}`);
}

const cmd = process.argv[2] || 'serve';
if (cmd === 'health') health();
else if (cmd === 'reset-admin') resetAdmin();
else if (cmd === 'version') console.log(VERSION);
else if (cmd === 'serve') serve().catch((e) => { console.error('avvio non riuscito:', e.message || e); process.exit(1); });
else { console.error(`comando sconosciuto: ${cmd}`); process.exit(2); }
