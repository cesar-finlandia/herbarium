import { createHmac, timingSafeEqual } from 'node:crypto';
import { ok, err, makeError } from '@fp/kernel';
import type { Result } from '@fp/kernel';

export function signWebhook(payloadJson: string, secret: string, timestampIso: string): string {
  if (typeof payloadJson !== 'string' || payloadJson.length > 1000000) throw new RangeError('payloadJson must be string 0..1000000 chars');
  if (typeof secret !== 'string' || secret.length !== 43 || !/^[A-Za-z0-9_-]{43}$/.test(secret)) throw new RangeError('secret must be 43 base64url chars');
  if (typeof timestampIso !== 'string' || Number.isNaN(Date.parse(timestampIso))) throw new RangeError('timestampIso invalid');
  const payloadToSign = timestampIso + '.' + payloadJson;
  const hex = createHmac('sha256', Buffer.from(secret, 'base64url')).update(payloadToSign, 'utf8').digest('hex');
  return 't=' + timestampIso + ',v1=' + hex;
}

export function verifyWebhook(header: string, payloadJson: string, secret: string, toleranceSeconds: number, nowIso: string): Result<void> {
  try {
    if (typeof header !== 'string' || !header.includes('t=') || !header.includes(',v1=')) {
      return err(makeError({ class: 'validation', code: 'notify.invalid_webhook_header', userMessage: 'Invalid webhook signature header.', operatorDetail: 'header missing t= or ,v1=', retryable: false }));
    }
    const parts = header.split(',');
    if (parts.length !== 2) {
      return err(makeError({ class: 'validation', code: 'notify.invalid_webhook_header', userMessage: 'Invalid webhook signature header.', operatorDetail: `header parts ${parts.length} expected 2`, retryable: false }));
    }
    const p0 = parts[0] as string;
    const p1 = parts[1] as string;
    if (!p0.startsWith('t=') || !p1.startsWith('v1=')) {
      return err(makeError({ class: 'validation', code: 'notify.invalid_webhook_header', userMessage: 'Invalid webhook signature header.', operatorDetail: 'header must start with t= and v1=', retryable: false }));
    }
    const tValue = p0.slice(2);
    const v1Value = p1.slice(3);
    if (!tValue || !v1Value) {
      return err(makeError({ class: 'validation', code: 'notify.invalid_webhook_header', userMessage: 'Invalid webhook signature header.', operatorDetail: 'tValue or v1Value empty', retryable: false }));
    }
    if (Number.isNaN(Date.parse(tValue))) {
      return err(makeError({ class: 'validation', code: 'notify.invalid_timestamp', userMessage: 'Invalid timestamp.', operatorDetail: `invalid tValue ${tValue}`, retryable: false }));
    }
    if (!/^[0-9a-f]{64}$/.test(v1Value)) {
      return err(makeError({ class: 'validation', code: 'notify.invalid_signature', userMessage: 'Invalid signature.', operatorDetail: `v1Value not 64 lower hex`, retryable: false }));
    }
    let expectedHex: string;
    try {
      expectedHex = createHmac('sha256', Buffer.from(secret, 'base64url')).update(tValue + '.' + payloadJson, 'utf8').digest('hex');
    } catch (e) {
      return err(makeError({ class: 'authorization', code: 'notify.signature_mismatch', userMessage: 'Webhook signature verification failed.', operatorDetail: String((e as Error)?.message ?? String(e)), retryable: false }));
    }
    let equal = false;
    try {
      equal = timingSafeEqual(Buffer.from(expectedHex, 'hex'), Buffer.from(v1Value, 'hex'));
    } catch {
      equal = false;
    }
    if (!equal) {
      return err(makeError({ class: 'authorization', code: 'notify.signature_mismatch', userMessage: 'Webhook signature verification failed.', operatorDetail: 'signature mismatch', retryable: false }));
    }
    const nowMs = Date.parse(nowIso);
    const tMs = Date.parse(tValue);
    if (Number.isNaN(nowMs)) {
      return err(makeError({ class: 'validation', code: 'notify.invalid_timestamp', userMessage: 'Invalid timestamp.', operatorDetail: `invalid nowIso ${nowIso}`, retryable: false }));
    }
    const ageMs = Math.abs(nowMs - tMs);
    if (ageMs > toleranceSeconds * 1000) {
      return err(makeError({ class: 'authorization', code: 'notify.timestamp_outside_tolerance', userMessage: 'Webhook timestamp outside tolerance.', operatorDetail: 'ageMs ' + ageMs + ' toleranceSeconds ' + toleranceSeconds, retryable: false }));
    }
    if (tMs > nowMs + 5000) {
      return err(makeError({ class: 'authorization', code: 'notify.timestamp_outside_tolerance', userMessage: 'Webhook timestamp outside tolerance.', operatorDetail: 'future skew >5000ms ageMs ' + ageMs + ' toleranceSeconds ' + toleranceSeconds, retryable: false }));
    }
    return ok(undefined);
  } catch (e) {
    return err(makeError({ class: 'validation', code: 'notify.invalid_webhook_header', userMessage: 'Invalid webhook signature header.', operatorDetail: String((e as Error)?.message ?? String(e)), retryable: false }));
  }
}
