import { ok, err, makeError } from '@fp/kernel';
import type { Result, Clock } from '@fp/kernel';
import * as fs from 'node:fs';
import * as path from 'node:path';

export interface EmailProvider { send(msg: { to: string; subject: string; html: string; text: string }): Promise<Result<{ providerId: string }>> }

export function createFileSinkEmailProvider(clock: Clock, mailDir: string = '.local/mail'): EmailProvider {
  return {
    async send(msg: { to: string; subject: string; html: string; text: string }): Promise<Result<{ providerId: string }>> {
      try {
        if (!/^[^@]+@[^@]+\.[^@]+$/.test(msg.to)) {
          return err(makeError({ class: 'validation', code: 'notify.invalid_email', userMessage: 'Invalid email address.', operatorDetail: `invalid email ${msg.to}`, retryable: false }));
        }
        if (typeof msg.subject !== 'string' || msg.subject.length < 1 || msg.subject.length > 200) {
          return err(makeError({ class: 'validation', code: 'notify.invalid_subject', userMessage: 'Invalid email subject.', operatorDetail: `subject length ${msg.subject?.length ?? 0} out of range 1..200`, retryable: false }));
        }
        if (typeof msg.html !== 'string' || msg.html.length < 1 || msg.html.length > 50000) {
          return err(makeError({ class: 'validation', code: 'notify.invalid_html', userMessage: 'Invalid email html.', operatorDetail: `html length ${msg.html?.length ?? 0} out of range 1..50000`, retryable: false }));
        }
        if (typeof msg.text !== 'string' || msg.text.length < 1 || msg.text.length > 50000) {
          return err(makeError({ class: 'validation', code: 'notify.invalid_text', userMessage: 'Invalid email text.', operatorDetail: `text length ${msg.text?.length ?? 0} out of range 1..50000`, retryable: false }));
        }
        if (msg.to.includes('bounced-') || msg.to === 'bounced@example.com') {
          return err(makeError({ class: 'upstream_unavailable', code: 'notify.bounced', userMessage: 'Email bounced.', operatorDetail: `bounced address ${msg.to}`, retryable: false }));
        }
        if (msg.to.includes('complained-') || msg.to === 'complained@example.com') {
          return err(makeError({ class: 'upstream_unavailable', code: 'notify.complained', userMessage: 'Email complained.', operatorDetail: `complained address ${msg.to}`, retryable: false }));
        }
        const providerId = 'mail_' + clock.now().getTime().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
        try {
          fs.mkdirSync(mailDir, { recursive: true });
        } catch (e) {
          return err(makeError({ class: 'internal', code: 'notify.filesink_write_failed', userMessage: 'Failed to write local mail; will retry.', operatorDetail: String(e), retryable: true }));
        }
        const at = clock.now().toISOString();
        const filePath = path.join(mailDir, `${Date.now()}_${providerId}.json`);
        const indexPath = path.join(mailDir, 'index.ndjson');
        try {
          fs.writeFileSync(filePath, JSON.stringify({ to: msg.to, subject: msg.subject, html: msg.html, text: msg.text, providerId, at }, null, 2), 'utf8');
          fs.appendFileSync(indexPath, JSON.stringify({ providerId, to: msg.to, at }) + '\n', 'utf8');
        } catch (e) {
          return err(makeError({ class: 'internal', code: 'notify.filesink_write_failed', userMessage: 'Failed to write local mail; will retry.', operatorDetail: String(e), retryable: true }));
        }
        return ok({ providerId });
      } catch (e) {
        return err(makeError({ class: 'internal', code: 'notify.filesink_write_failed', userMessage: 'Failed to write local mail; will retry.', operatorDetail: String(e), retryable: true }));
      }
    },
  };
}

export const fileSinkEmailProvider: EmailProvider = createFileSinkEmailProvider({ now: () => new Date(), sleep: async (ms: number) => new Promise((r) => setTimeout(r, ms)) }, '.local/mail');
