import { connect as netConnect, type Socket } from 'node:net';
import { connect as tlsConnect, type TLSSocket } from 'node:tls';
import { randomBytes } from 'node:crypto';
import { hostname } from 'node:os';

export interface Smtp { host: string; port: number; security: 'tls' | 'starttls' | 'none'; user: string; pass: string; from: string; name?: string }
export interface Mail { to: string; subject: string; html: string; text: string }

const EMAIL = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/;
export const validEmail = (s: string) => EMAIL.test(s) && s.length <= 254;

class Conn {
  private buf = '';
  private waiters: ((line: string) => void)[] = [];
  private err: Error | null = null;
  constructor(public sock: Socket | TLSSocket, private timeout: number) { this.bind(); }
  bind() {
    this.sock.setEncoding('utf8');
    this.sock.setTimeout(this.timeout, () => this.fail(new Error('timeout del server di posta')));
    this.sock.on('data', (d: string) => { this.buf += d; this.flush(); });
    this.sock.on('error', (e) => this.fail(e));
    this.sock.on('close', () => this.fail(new Error('connessione chiusa dal server di posta')));
  }
  private fail(e: Error) { if (!this.err) this.err = e; const w = this.waiters.splice(0); for (const f of w) f(''); }
  private flush() {
    while (this.waiters.length) {
      let pos = 0, end = -1;
      for (;;) {
        const nl = this.buf.indexOf('\n', pos);
        if (nl < 0) break;
        const line = this.buf.slice(pos, nl).replace(/\r$/, '');
        pos = nl + 1;
        if (/^\d{3}(?: |$)/.test(line)) { end = pos; break; }
      }
      if (end < 0) return;
      const reply = this.buf.slice(0, end).replace(/\r/g, '').trimEnd();
      this.buf = this.buf.slice(end);
      this.waiters.shift()!(reply);
    }
  }
  read(): Promise<string> {
    return new Promise((res, rej) => {
      if (this.err) return rej(this.err);
      this.waiters.push((line) => (this.err ? rej(this.err) : res(line)));
      this.flush();
    });
  }
  async cmd(line: string | null, expect: number[], what: string): Promise<string> {
    if (line != null) this.sock.write(line + '\r\n');
    const r = await this.read();
    const code = +r.slice(0, 3);
    if (!expect.includes(code)) throw new Error(`${what}: ${r.split('\n').pop()?.slice(0, 200)}`);
    return r;
  }
  close() { try { this.sock.end(); } catch {} }
}

function open(s: Smtp, timeout: number): Promise<Socket | TLSSocket> {
  return new Promise((res, rej) => {
    const sock = s.security === 'tls'
      ? tlsConnect({ host: s.host, port: s.port, servername: s.host, minVersion: 'TLSv1.2' }, () => res(sock))
      : netConnect({ host: s.host, port: s.port }, () => res(sock));
    sock.once('error', rej);
    sock.setTimeout(timeout, () => { sock.destroy(); rej(new Error('impossibile raggiungere il server di posta')); });
  });
}

function upgrade(sock: Socket, host: string): Promise<TLSSocket> {
  return new Promise((res, rej) => {
    sock.removeAllListeners('data'); sock.removeAllListeners('close'); sock.removeAllListeners('error'); sock.removeAllListeners('timeout');
    const t = tlsConnect({ socket: sock, servername: host, minVersion: 'TLSv1.2' }, () => res(t));
    t.once('error', rej);
  });
}

const b64 = (s: string | Buffer) => Buffer.from(s).toString('base64');
const wrap = (s: string) => s.replace(/.{1,76}/g, '$&\r\n');
const encWord = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);
const addr = (s: string) => /<([^>]+)>/.exec(s)?.[1] ?? s.trim();

export function buildMessage(s: Smtp, m: Mail, date = new Date()): string {
  const boundary = 'marea-' + randomBytes(12).toString('hex');
  const fromAddr = addr(s.from);
  const domain = fromAddr.split('@')[1] || 'marea.local';
  const head = [
    `From: ${encWord(s.name || 'Marea')} <${fromAddr}>`,
    `To: <${m.to}>`,
    `Subject: ${encWord(m.subject)}`,
    `Date: ${date.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${randomBytes(16).toString('hex')}@${domain}>`,
    'MIME-Version: 1.0',
    'Auto-Submitted: auto-generated',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ];
  const part = (type: string, body: string) => [`--${boundary}`, `Content-Type: ${type}; charset=UTF-8`, 'Content-Transfer-Encoding: base64', '', wrap(b64(body))].join('\r\n');
  return [...head, '', part('text/plain', m.text), part('text/html', m.html), `--${boundary}--`, ''].join('\r\n');
}

export async function sendMail(s: Smtp, m: Mail, timeout = 20_000): Promise<void> {
  if (!validEmail(m.to)) throw new Error('indirizzo del destinatario non valido');
  if (!validEmail(addr(s.from))) throw new Error('indirizzo del mittente non valido');
  let c = new Conn(await open(s, timeout), timeout);
  try {
    await c.cmd(null, [220], 'saluto');
    const me = hostname().replace(/[^A-Za-z0-9.-]/g, '') || 'marea';
    let ehlo = await c.cmd(`EHLO ${me}`, [250], 'EHLO');
    if (s.security === 'starttls') {
      if (!/STARTTLS/i.test(ehlo)) throw new Error('il server non supporta STARTTLS');
      await c.cmd('STARTTLS', [220], 'STARTTLS');
      c = new Conn(await upgrade(c.sock as Socket, s.host), timeout);
      ehlo = await c.cmd(`EHLO ${me}`, [250], 'EHLO');
    }
    if (s.user) {
      if (s.security === 'none') throw new Error('per autenticarsi serve una connessione cifrata (TLS o STARTTLS)');
      if (/AUTH[ =][^\n]*PLAIN/i.test(ehlo)) await c.cmd(`AUTH PLAIN ${b64(`\0${s.user}\0${s.pass}`)}`, [235], 'autenticazione');
      else {
        await c.cmd('AUTH LOGIN', [334], 'autenticazione');
        await c.cmd(b64(s.user), [334], 'autenticazione');
        await c.cmd(b64(s.pass), [235], 'autenticazione');
      }
    }
    await c.cmd(`MAIL FROM:<${addr(s.from)}>`, [250], 'mittente');
    await c.cmd(`RCPT TO:<${m.to}>`, [250, 251], 'destinatario');
    await c.cmd('DATA', [354], 'DATA');
    const body = buildMessage(s, m).replace(/\r\n\./g, '\r\n..');
    await c.cmd(body + '\r\n.', [250], 'invio');
    await c.cmd('QUIT', [221], 'QUIT').catch(() => {});
  } finally { c.close(); }
}
