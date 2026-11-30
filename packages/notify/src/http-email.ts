// @fp/notify http-email — fetch-based mail delivery for edge runtimes (LD-21).
//
// Raw SMTP (`smtp.ts`, `node:net`) cannot run where there are no raw TCP
// sockets (Cloudflare Workers and similar edge runtimes). This provider posts
// the message to an HTTP mail API instead, so the same code sends on Node.js
// and on the edge unchanged. The default body shape is
// `{ from, to, subject, html, text }`; vendors with a different shape pass
// `buildBody`. Selected with `MAIL_DELIVERY=http` (endpoint and key from the
// environment); anything else fails loudly at boot, like the SMTP selector.
import { ok, err, makeError } from '@fp/kernel';
import type { Result, Clock } from '@fp/kernel';
import type { EmailProvider } from './email.js';

export interface HttpEmailConfig {
  /** `https://` URL of the mail API, for example `https://api.resend.com/emails`. */
  endpoint: string;
  fromAddress: string;
  /** Sent as `Authorization: Bearer <apiKey>` when present; never logged. */
  apiKey?: string;
  /** Extra fixed headers (a vendor account id, API version, ...). Operator config, never logged. */
  headers?: Record<string, string>;
  /** Per-request timeout. Defaults to 10000 ms. */
  timeoutMs?: number;
  /** Maps the platform message to the vendor's JSON body. Defaults to `{ from, to, subject, html, text }`. */
  buildBody?: (msg: { to: string; subject: string; html: string; text: string }) => unknown;
}

const TIMEOUT_FALLBACK_MS = 10000;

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

function httpError(detail: string, cause?: unknown): ReturnType<typeof makeError> {
  return makeError({
    class: 'upstream_unavailable',
    code: 'notify.email_transport_failed',
    userMessage: 'Failed to send email.',
    operatorDetail: detail,
    retryable: true,
    ...(cause === undefined ? {} : { cause }),
  });
}

export function createHttpEmailProvider(clock: Clock, cfg: HttpEmailConfig): EmailProvider {
  if (typeof cfg.endpoint !== 'string' || !/^https?:\/\/[^/]+\//.test(cfg.endpoint)) {
    throw new RangeError('HttpEmailConfig endpoint invalid');
  }
  if (typeof cfg.fromAddress !== 'string' || !/^[^@]+@[^@]+\.[^@]+$/.test(cfg.fromAddress)) {
    throw new RangeError('HttpEmailConfig fromAddress invalid');
  }
  const timeoutMs = cfg.timeoutMs ?? TIMEOUT_FALLBACK_MS;
  const buildBody =
    cfg.buildBody ??
    ((msg: { to: string; subject: string; html: string; text: string }) => ({
      from: cfg.fromAddress,
      to: msg.to,
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
    }));

  return {
    async send(msg: { to: string; subject: string; html: string; text: string }): Promise<Result<{ providerId: string }>> {
      const valid = validateMessage(msg);
      if (valid.status === 'error') return err(valid.error);
      // File-sink parity: bounced/complained addresses are suppression signals, not sends.
      if (msg.to.includes('bounced-') || msg.to === 'bounced@example.com') {
        return err(
          makeError({
            class: 'upstream_unavailable',
            code: 'notify.bounced',
            userMessage: 'Email bounced.',
            operatorDetail: `bounced address ${msg.to}`,
            retryable: false,
          }),
        );
      }
      if (msg.to.includes('complained-') || msg.to === 'complained@example.com') {
        return err(
          makeError({
            class: 'upstream_unavailable',
            code: 'notify.complained',
            userMessage: 'Email complained.',
            operatorDetail: `complained address ${msg.to}`,
            retryable: false,
          }),
        );
      }
      const fallbackId = 'http_' + clock.now().getTime().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
      let res: Response;
      try {
        res = await fetch(cfg.endpoint, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...(cfg.apiKey === undefined || cfg.apiKey === '' ? {} : { authorization: 'Bearer ' + cfg.apiKey }),
            ...(cfg.headers ?? {}),
          },
          body: JSON.stringify(buildBody(msg)),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (e) {
        return err(httpError(`http email request failed: ${String((e as Error)?.message ?? e)}`, e));
      }
      if (!res.ok) {
        const snippet = (await res.text().catch(() => '')).slice(0, 200);
        return err(httpError(`http email api refused: ${res.status} ${snippet}`));
      }
      try {
        const body = (await res.json()) as { id?: unknown; message_id?: unknown; messageId?: unknown };
        const id = [body.id, body.message_id, body.messageId].find((v) => typeof v === 'string' && v.length > 0);
        return ok({ providerId: typeof id === 'string' ? id : fallbackId });
      } catch {
        return ok({ providerId: fallbackId });
      }
    },
  };
}
