import { describe, expect, it } from 'vitest';
import { createServer } from 'node:net';
import { buildMessage, sendMail, validEmail } from '../server/mail';

function fakeSmtp(): Promise<{ port: number; log: string[]; data: () => string; close: () => void }> {
  const log: string[] = [];
  let data = '';
  return new Promise((res) => {
    const srv = createServer((s) => {
      let inData = false, buf = '';
      s.write('220 fake ESMTP\r\n');
      s.on('data', (d) => {
        buf += d.toString();
        let i;
        while ((i = buf.indexOf('\r\n')) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 2);
          if (inData) { if (line === '.') { inData = false; s.write('250 queued\r\n'); } else data += line + '\n'; continue; }
          log.push(line);
          if (line.startsWith('EHLO')) s.write('250-fake\r\n250-AUTH LOGIN\r\n250 SIZE 1000000\r\n');
          else if (line === 'AUTH LOGIN') s.write('334 VXNlcm5hbWU6\r\n');
          else if (log.length && log[log.length - 2] === 'AUTH LOGIN') s.write('334 UGFzc3dvcmQ6\r\n');
          else if (log.length > 2 && log[log.length - 3] === 'AUTH LOGIN') s.write('235 ok\r\n');
          else if (line.startsWith('MAIL') || line.startsWith('RCPT')) s.write('250 ok\r\n');
          else if (line === 'DATA') { inData = true; s.write('354 go\r\n'); }
          else if (line === 'QUIT') { s.write('221 bye\r\n'); s.end(); }
          else s.write('500 ?\r\n');
        }
      });
    }).listen(0, '127.0.0.1', () => res({ port: (srv.address() as { port: number }).port, log, data: () => data, close: () => srv.close() }));
  });
}

describe('mail', () => {
  it('validates addresses', () => {
    expect(validEmail('a@b.it')).toBe(true);
    expect(validEmail('a@b')).toBe(false);
    expect(validEmail('a b@c.it')).toBe(false);
  });
  it('builds a multipart message with encoded subject', () => {
    const m = buildMessage({ host: 'h', port: 25, security: 'none', user: '', pass: '', from: 'Marea <noreply@x.it>' }, { to: 'u@x.it', subject: 'Settimana più', html: '<b>ciao</b>', text: 'ciao' });
    expect(m).toMatch(/Subject: =\?UTF-8\?B\?/);
    expect(m).toMatch(/multipart\/alternative/);
    expect(m).toContain(Buffer.from('<b>ciao</b>').toString('base64'));
  });
  it('talks SMTP and refuses plain-text auth', async () => {
    const f = await fakeSmtp();
    await sendMail({ host: '127.0.0.1', port: f.port, security: 'none', user: '', pass: '', from: 'noreply@x.it' }, { to: 'u@x.it', subject: 'Prova', html: '<p>x</p>', text: 'x' });
    expect(f.log.slice(0, 1)[0]).toMatch(/^EHLO /);
    expect(f.log).toContain('MAIL FROM:<noreply@x.it>');
    expect(f.log).toContain('RCPT TO:<u@x.it>');
    expect(f.data()).toContain('Subject: Prova');
    await expect(sendMail({ host: '127.0.0.1', port: f.port, security: 'none', user: 'u', pass: 'p', from: 'noreply@x.it' }, { to: 'u@x.it', subject: 'P', html: 'x', text: 'x' })).rejects.toThrow(/cifrata/);
    f.close();
  });
});
