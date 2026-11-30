// @fp/notify smtp — plain SMTP delivery for the local mail sink (`NTF-01`).
//
// The file sink (`email.ts`) is what offline tests read: a sign-in link this function
// cannot find is a link the platform never sent. But the offline stack also runs
// mailpit (`infra/docker/compose.yaml`), and nothing ever spoke to it — case `11-06`
// ("lands in mailpit") had no path to green. This provider closes that gap with a
// dependency-free SMTP client (no auth, no TLS: mailpit's plain port), selected by
// `MAIL_DELIVERY=file|smtp|both` in the app compositions.
//
// `both` keeps the file sink as the authority and relays to mailpit best-effort: an
// SMTP failure is swallowed, so a down mailpit degrades to "no visual inbox" rather
// than failing the notification (`NTF-N1`). `smtp` alone is for operators who run a
// real MTA; there a relay failure is a delivery failure and is reported.
import { ok, err, makeError } from '@fp/kernel';
import type { Result, Clock } from '@fp/kernel';
import { connect } from 'node:net';
import type { EmailProvider } from './email.js';
import { createHttpEmailProvider } from './http-email.js';

export interface SmtpConfig {
  host: string;
  port: number;
  fromAddress: string;
  /** Per-command timeout. Defaults to 5000 ms; refused connections fail faster. */
  timeoutMs?: number;
}

const CONNECT_TIMEOUT_FALLBACK_MS = 5000;

function validateMessage(msg: { to: string; subject: string; html: string; text: string }): Result<void> {
  if (!/^[^@]+@[^@]+\.[^@]+$/.test(msg.to)) {
    return err(
      makeError({
        class: 'validation',
        code: 'notify.invalid_email',
        userMessage: 'Invalid email address.',
        operatorDetail: `invalid email ${msg.to}`,
        retryable: false,
      }),
    );
  }
  if (typeof msg.subject !== 'string' || msg.subject.length < 1 || msg.subject.length > 200) {
    return err(
      makeError({
        class: 'validation',
        code: 'notify.invalid_subject',
        userMessage: 'Invalid email subject.',
        operatorDetail: `subject length ${msg.subject?.length ?? 0} out of range 1..200`,
        retryable: false,
      }),
    );
  }
  if (typeof msg.html !== 'string' || msg.html.length < 1 || msg.html.length > 50000) {
    return err(
      makeError({
        class: 'validation',
        code: 'notify.invalid_html',
        userMessage: 'Invalid email html.',
        operatorDetail: `html length ${msg.html?.length ?? 0} out of range 1..50000`,
        retryable: false,
      }),
    );
  }
  if (typeof msg.text !== 'string' || msg.text.length < 1 || msg.text.length > 50000) {
    return err(
      makeError({
        class: 'validation',
        code: 'notify.invalid_text',
        userMessage: 'Invalid email text.',
        operatorDetail: `text length ${msg.text?.length ?? 0} out of range 1..50000`,
        retryable: false,
      }),
    );
  }
  return ok(undefined);
}

function smtpError(code: string, detail: string, retryable: boolean, cause?: unknown): ReturnType<typeof makeError> {
  return makeError({
    class: retryable ? 'upstream_unavailable' : 'validation',
    code,
    userMessage: 'Failed to send email.',
    operatorDetail: detail,
    retryable,
    ...(cause === undefined ? {} : { cause }),
  });
}

/** Reads SMTP reply lines until the final line (code + space), returning the code. */
async function readReply(
  socket: import('node:net').Socket,
  buffer: { text: string },
  timeoutMs: number,
  what = 'reply',
): Promise<{ code: number; text: string }> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const idx = buffer.text.indexOf('\r\n');
    if (idx >= 0) {
      const lines = buffer.text.slice(0, idx).split('\r\n');
      const last = lines[lines.length - 1] as string;
      const code = Number(last.slice(0, 3));
      const done = last[3] === ' ';
      buffer.text = buffer.text.slice(idx + 2);
      // Multiline replies (EHLO) arrive as several lines; keep consuming until `code + space`.
      if (done && Number.isFinite(code)) return { code, text: lines.join('\n') };
      if (done) throw new Error(`unparseable SMTP reply: ${last}`);
      continue;
    }
    if (Date.now() > deadline) throw new Error(`SMTP reply timeout waiting for ${what}`);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`SMTP reply timeout waiting for ${what}`)), Math.max(1, deadline - Date.now()));
      // The persistent `socket.on('data')` accumulator owns appending; this waiter
      // only wakes the loop. Appending here as well delivered every chunk twice,
      // so a consumed greeting haunted the next reply.
      socket.once('data', () => {
        clearTimeout(timer);
        resolve();
      });
      socket.once('error', (e: Error) => {
        clearTimeout(timer);
        reject(e);
      });
      socket.once('close', () => {
        clearTimeout(timer);
        reject(new Error('SMTP connection closed while waiting for reply'));
      });
    });
  }
}

function writeLine(socket: import('node:net').Socket, line: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    socket.write(line + '\r\n', (e?: Error | null) => {
      if (e !== undefined && e !== null) reject(e);
      else resolve();
    });
  });
}

async function expectCode(
  socket: import('node:net').Socket,
  buffer: { text: string },
  timeoutMs: number,
  want: number[],
  what: string,
): Promise<{ code: number; text: string }> {
  const reply = await readReply(socket, buffer, timeoutMs, what);
  if (!want.includes(reply.code)) {
    throw new Error(`SMTP ${what}: expected ${want.join('/')} got ${reply.code} ${reply.text.slice(0, 200)}`);
  }
  return reply;
}

export function createSmtpEmailProvider(clock: Clock, cfg: SmtpConfig): EmailProvider {
  if (typeof cfg.host !== 'string' || cfg.host.length === 0) throw new RangeError('SmtpConfig host invalid');
  if (!Number.isInteger(cfg.port) || cfg.port < 1 || cfg.port > 65535) throw new RangeError('SmtpConfig port invalid');
  if (typeof cfg.fromAddress !== 'string' || !/^[^@]+@[^@]+\.[^@]+$/.test(cfg.fromAddress)) {
    throw new RangeError('SmtpConfig fromAddress invalid');
  }
  const timeoutMs = cfg.timeoutMs ?? CONNECT_TIMEOUT_FALLBACK_MS;

  return {
    async send(msg: { to: string; subject: string; html: string; text: string }): Promise<Result<{ providerId: string }>> {
      const valid = validateMessage(msg);
      if (valid.status === 'error') return err(valid.error);
      // File-sink parity: bounced/complained addresses are suppression signals, not sends.
      if (msg.to.includes('bounced-') || msg.to === 'bounced@example.com') {
        return err(smtpError('notify.bounced', `bounced address ${msg.to}`, false));
      }
      if (msg.to.includes('complained-') || msg.to === 'complained@example.com') {
        return err(smtpError('notify.complained', `complained address ${msg.to}`, false));
      }
      const providerId = 'smtp_' + clock.now().getTime().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
      const socket = connect({ host: cfg.host, port: cfg.port });
      const buffer = { text: '' };
      socket.setTimeout(timeoutMs);
      // Attach before the handshake completes: mailpit greets in the same tick as
      // the accept, and a listener attached after `connect` resolves never sees it.
      socket.on('data', (chunk: Buffer) => {
        buffer.text += chunk.toString('utf8');
      });
      // A persistent error sink so a reset between two reply waits is reported by
      // the pending `once('error')`, never thrown as uncaught.
      socket.on('error', () => {
        // reported through the pending waiter or the write callback
      });
      try {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error(`SMTP connect timeout ${cfg.host}:${cfg.port}`)), timeoutMs);
          if (typeof (timer as unknown as { unref?: () => void }).unref === 'function') {
            (timer as unknown as { unref: () => void }).unref();
          }
          socket.once('connect', () => {
            clearTimeout(timer);
            resolve();
          });
          socket.once('error', (e: Error) => {
            clearTimeout(timer);
            reject(e);
          });
        });
        await expectCode(socket, buffer, timeoutMs, [220], 'greeting');
        await writeLine(socket, 'EHLO productization');
        await expectCode(socket, buffer, timeoutMs, [250], 'EHLO');
        await writeLine(socket, `MAIL FROM:<${cfg.fromAddress}>`);
        await expectCode(socket, buffer, timeoutMs, [250], 'MAIL FROM');
        await writeLine(socket, `RCPT TO:<${msg.to}>`);
        try {
          await expectCode(socket, buffer, timeoutMs, [250, 251], 'RCPT TO');
        } catch (e) {
          const detail = String((e as Error)?.message ?? e);
          if (/got 55\d/.test(detail)) return err(smtpError('notify.bounced', `recipient refused ${msg.to}: ${detail}`, false));
          return err(smtpError('notify.email_transport_failed', detail, true));
        }
        await writeLine(socket, 'DATA');
        await expectCode(socket, buffer, timeoutMs, [354], 'DATA');
        // Dot-stuffing per RFC 5321 §4.5.2: a content line starting with '.'
        // gains another '.'. The terminating '.' is protocol, not content, and
        // is appended after stuffing — stuffing it would hang the server
        // waiting for a terminator that never arrives.
        const contentLines = [
          `From: ${cfg.fromAddress}`,
          `To: ${msg.to}`,
          `Subject: ${msg.subject.replace(/\r?\n/g, ' ')}`,
          'MIME-Version: 1.0',
          'Content-Type: text/html; charset=utf-8',
          `X-Provider-Id: ${providerId}`,
          '',
          ...msg.html.split(/\r?\n/),
        ];
        const stuffed = contentLines.map((line) => (line.startsWith('.') ? '.' + line : line)).join('\r\n');
        await writeLine(socket, stuffed + '\r\n.');
        await expectCode(socket, buffer, timeoutMs, [250], 'message');
        try {
          await writeLine(socket, 'QUIT');
          await readReply(socket, buffer, timeoutMs, 'QUIT');
        } catch {
          // The message is accepted; a QUIT failure is not a delivery failure.
        }
        return ok({ providerId });
      } catch (e) {
        return err(smtpError('notify.email_transport_failed', String((e as Error)?.message ?? e), true, e));
      } finally {
        try {
          socket.destroy();
        } catch {
          // never let teardown fail the send
        }
      }
    },
  };
}

/**
 * File sink as the authority, SMTP as a best-effort relay.
 *
 * The relay exists so an operator watching mailpit sees what the platform sent;
 * it must never decide whether the notification was delivered (`NTF-N1`), so its
 * errors are swallowed and the primary's result is returned unchanged.
 */
export function createDualWriteEmailProvider(primary: EmailProvider, relay: EmailProvider): EmailProvider {
  return {
    async send(msg: { to: string; subject: string; html: string; text: string }): Promise<Result<{ providerId: string }>> {
      const first = await primary.send(msg);
      if (first.status === 'error') return first;
      try {
        await relay.send(msg);
      } catch {
        // the relay is observability, not delivery
      }
      return first;
    },
  };
}

/**
 * Selects the email provider from the environment. `MAIL_DELIVERY` defaults to
 * `file`; `both` dual-writes to the file sink and to `MAIL_SMTP_HOST:MAIL_SMTP_PORT`
 * (mailpit in the offline stack); `http` posts to `MAIL_HTTP_ENDPOINT` (an HTTP
 * mail API, the only option on edge runtimes without raw TCP sockets). Anything
 * else fails loudly at boot — silently dropping mail is the failure this module
 * exists to prevent.
 */
export function emailProviderFromEnv(
  clock: Clock,
  deps: { fileSink: EmailProvider },
  env: {
    MAIL_DELIVERY?: string;
    MAIL_SMTP_HOST?: string;
    MAIL_SMTP_PORT?: string;
    MAIL_HTTP_ENDPOINT?: string;
    MAIL_HTTP_API_KEY?: string;
    NOTIFY_FROM_ADDRESS?: string;
  },
): EmailProvider {
  const mode = (env.MAIL_DELIVERY ?? 'file').toLowerCase();
  if (mode === 'file') return deps.fileSink;
  if (mode === 'smtp' || mode === 'both') {
    const host = env.MAIL_SMTP_HOST ?? '127.0.0.1';
    const port = Number(env.MAIL_SMTP_PORT ?? 1025);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new RangeError('MAIL_SMTP_PORT invalid');
    const fromAddress = env.NOTIFY_FROM_ADDRESS ?? 'noreply@example.com';
    const smtp = createSmtpEmailProvider(clock, { host, port, fromAddress });
    if (mode === 'smtp') return smtp;
    return createDualWriteEmailProvider(deps.fileSink, smtp);
  }
  if (mode === 'http') {
    const endpoint = env.MAIL_HTTP_ENDPOINT ?? '';
    const fromAddress = env.NOTIFY_FROM_ADDRESS ?? 'noreply@example.com';
    const key = env.MAIL_HTTP_API_KEY;
    return createHttpEmailProvider(clock, {
      endpoint,
      fromAddress,
      ...(key === undefined || key === '' ? {} : { apiKey: key }),
    });
  }
  throw new RangeError(`MAIL_DELIVERY invalid: ${env.MAIL_DELIVERY}`);
}
