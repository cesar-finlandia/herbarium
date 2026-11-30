import { ok, err, makeError } from '@fp/kernel';
import type { Result, Clock, IdGenerator, TenantId } from '@fp/kernel';
import type { ConsentResolver, CorrelationSet } from '@fp/kernel';
import type { PlatformStore } from '@fp/data';
import type { Observability } from '@fp/observability';
import type { Notify, Notification } from '../index.js';
import type { WhatsAppProvider } from './provider.js';
import type { WhatsAppTemplateSend, WhatsAppSessionSend } from './templates.js';
import { resolveTemplate, validateVariables } from './registry.js';
import { CONSENT_REQUIRED_BY_CATEGORY } from './gating.js';
import { isMarketingThrottled } from './health.js';
import { emitWhatsappUsage } from './metering.js';

export type ChannelKind = 'whatsapp' | 'email' | 'in_app';

export const WHATSAPP_TENANT_CHANNEL_ORDER_DEFAULT: ChannelKind[] = ['whatsapp', 'email', 'in_app'];
export const WHATSAPP_SUBJECT_REF_PREFIX = 'tel:';
export const WHATSAPP_IDEMPOTENCY_WINDOW_DAYS = 30;

const E164_REGEX = /^\+[1-9][0-9]{7,14}$/;
const IDEMPOTENCY_REGEX = /^[a-z0-9][a-z0-9_-]{1,127}$/;

function mapRow(row: Record<string, unknown>): Notification {
  return {
    notificationId: String(row.notification_id ?? row.notificationId),
    recipient: {},
    category: String(row.category ?? 'engagement') as Notification['category'],
    template: String(row.template ?? ''),
    templateVersion: Number(row.template_version ?? 1),
    channel: 'email',
    state: String(row.state ?? 'sent') as Notification['state'],
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

export function createWhatsappSubObject(deps: { provider: WhatsAppProvider | undefined; store: PlatformStore; clock: Clock; ids: IdGenerator; obs: Observability; consent: ConsentResolver; productIdForMetering?: TenantId | undefined }): Notify['whatsapp'] {
  async function sendTemplate(req: WhatsAppTemplateSend): Promise<Result<Notification>> {
    if (!deps.provider) {
      return err(makeError({ class: 'not_found', code: 'notify.whatsapp_disabled', userMessage: 'WhatsApp is not enabled for this tenant.', operatorDetail: 'whatsapp dep absent', retryable: false }));
    }
    if (!E164_REGEX.test(req.toE164)) {
      return err(makeError({ class: 'validation', code: 'notify.invalid_e164', userMessage: 'Invalid recipient number.', operatorDetail: req.toE164, retryable: false }));
    }
    if (!IDEMPOTENCY_REGEX.test(req.idempotencyKey)) {
      return err(makeError({ class: 'validation', code: 'notify.invalid_idempotency_key', userMessage: 'Invalid idempotency key.', operatorDetail: req.idempotencyKey, retryable: false }));
    }
    const existing = await deps.store.query<Record<string, unknown>>('SELECT notification_id, state FROM notifications WHERE notification_id=$1', [req.idempotencyKey]);
    if (existing.status === 'ok' && existing.value.length > 0) {
      const full = await deps.store.query<Record<string, unknown>>('SELECT * FROM notifications WHERE notification_id=$1', [req.idempotencyKey]);
      if (full.status === 'ok' && full.value.length > 0) return ok(mapRow(full.value[0] as Record<string, unknown>));
    }
    const tpl = await resolveTemplate(deps.store, req.templateName, req.templateLocale);
    if (tpl.status === 'error') return err(tpl.error);
    const vv = validateVariables(tpl.value, req.variables);
    if (vv.status === 'error') return err(vv.error);
    const subjectRef = `${WHATSAPP_SUBJECT_REF_PREFIX}${req.toE164}`;
    const purpose = CONSENT_REQUIRED_BY_CATEGORY[tpl.value.category];
    const granted = await deps.consent.isGranted(req.tenantId, subjectRef, purpose);
    if (!granted) {
      try {
        await deps.store.query('INSERT INTO notifications(notification_id, tenant_id, category, template, state, created_at) VALUES ($1,$2,$3,$4,$5,$6)', [req.idempotencyKey, String(req.tenantId), 'engagement', req.templateName, 'suppressed', deps.clock.now().toISOString()]);
      } catch {}
      return err(makeError({ class: 'authorization', code: 'notify.consent_absent', userMessage: 'Required consent is absent for this message.', operatorDetail: purpose, retryable: false }));
    }
    if (tpl.value.category === 'marketing') {
      const throttled = await isMarketingThrottled(req.numberId, deps.store, deps.clock).catch(() => false);
      if (throttled) {
        return err(makeError({ class: 'rate_limited', code: 'notify.whatsapp_number_degraded', userMessage: 'Sending number is degraded; marketing throttled.', operatorDetail: req.numberId, retryable: true }));
      }
    }
    const prov = await deps.provider.sendTemplate(req);
    if (prov.status === 'error') {
      if (prov.error.class === 'rate_limited' || prov.error.class === 'upstream_unavailable') return err(prov.error);
      try {
        await deps.store.query('INSERT INTO notifications(notification_id, tenant_id, category, template, state, created_at) VALUES ($1,$2,$3,$4,$5,$6)', [req.idempotencyKey, String(req.tenantId), 'engagement', req.templateName, 'suppressed', deps.clock.now().toISOString()]);
      } catch {}
      return err(prov.error);
    }
    const nowIso = deps.clock.now().toISOString();
    await deps.store.query('INSERT INTO notifications(notification_id, tenant_id, category, template, template_version, channel, state, created_at, sent_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)', [req.idempotencyKey, String(req.tenantId), 'engagement', req.templateName, 1, 'email', 'sent', nowIso]);
    try {
      emitWhatsappUsage({ tenantId: req.tenantId, productId: (deps.productIdForMetering ?? req.tenantId) as never, receipt: prov.value, correlation: req.correlation, ids: deps.ids, clock: deps.clock, obs: deps.obs });
    } catch {}
    return ok({ notificationId: req.idempotencyKey, recipient: {}, category: 'engagement', template: req.templateName, templateVersion: 1, channel: 'email', state: 'sent', createdAt: nowIso, sentAt: nowIso });
  }

  async function sendSession(req: WhatsAppSessionSend): Promise<Result<Notification>> {
    if (!deps.provider) {
      return err(makeError({ class: 'not_found', code: 'notify.whatsapp_disabled', userMessage: 'WhatsApp is not enabled for this tenant.', operatorDetail: 'whatsapp dep absent', retryable: false }));
    }
    if (!E164_REGEX.test(req.toE164)) {
      return err(makeError({ class: 'validation', code: 'notify.invalid_e164', userMessage: 'Invalid recipient number.', operatorDetail: req.toE164, retryable: false }));
    }
    if (!IDEMPOTENCY_REGEX.test(req.idempotencyKey)) {
      return err(makeError({ class: 'validation', code: 'notify.invalid_idempotency_key', userMessage: 'Invalid idempotency key.', operatorDetail: req.idempotencyKey, retryable: false }));
    }
    if (typeof req.body !== 'string' || req.body.length < 1 || req.body.length > 4096) {
      return err(makeError({ class: 'validation', code: 'notify.invalid_body', userMessage: 'Invalid message body.', operatorDetail: 'body length', retryable: false }));
    }
    const existing = await deps.store.query<Record<string, unknown>>('SELECT notification_id, state FROM notifications WHERE notification_id=$1', [req.idempotencyKey]);
    if (existing.status === 'ok' && existing.value.length > 0) {
      const full = await deps.store.query<Record<string, unknown>>('SELECT * FROM notifications WHERE notification_id=$1', [req.idempotencyKey]);
      if (full.status === 'ok' && full.value.length > 0) return ok(mapRow(full.value[0] as Record<string, unknown>));
    }
    const subjectRef = `${WHATSAPP_SUBJECT_REF_PREFIX}${req.toE164}`;
    const granted = await deps.consent.isGranted(req.tenantId, subjectRef, 'service_reminder');
    if (!granted) {
      return err(makeError({ class: 'authorization', code: 'notify.consent_absent', userMessage: 'Required consent is absent for this message.', operatorDetail: 'service_reminder', retryable: false }));
    }
    const prov = await deps.provider.sendSessionMessage(req);
    if (prov.status === 'error') return err(prov.error);
    const nowIso = deps.clock.now().toISOString();
    await deps.store.query('INSERT INTO notifications(notification_id, tenant_id, category, template, template_version, channel, state, created_at, sent_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)', [req.idempotencyKey, String(req.tenantId), 'engagement', 'session', 1, 'email', 'sent', nowIso]);
    try {
      emitWhatsappUsage({ tenantId: req.tenantId, productId: (deps.productIdForMetering ?? req.tenantId) as never, receipt: prov.value, correlation: req.correlation, ids: deps.ids, clock: deps.clock, obs: deps.obs });
    } catch {}
    return ok({ notificationId: req.idempotencyKey, recipient: {}, category: 'engagement', template: 'session', templateVersion: 1, channel: 'email', state: 'sent', createdAt: nowIso, sentAt: nowIso });
  }

  async function health(numberId: string): Promise<Result<import('./health.js').WhatsAppNumberHealth>> {
    if (!deps.provider) {
      return err(makeError({ class: 'not_found', code: 'notify.whatsapp_disabled', userMessage: 'WhatsApp is not enabled for this tenant.', operatorDetail: 'whatsapp dep absent', retryable: false }));
    }
    return deps.provider.numberHealth(numberId);
  }

  return { sendTemplate, sendSession, health };
}

export function resolveChannelOrder(stored: unknown): ChannelKind[] {
  if (Array.isArray(stored) && stored.every((c) => c === 'whatsapp' || c === 'email' || c === 'in_app')) return stored as ChannelKind[];
  return WHATSAPP_TENANT_CHANNEL_ORDER_DEFAULT;
}

export function resolveChannel(input: { whatsappEnabled: boolean; whatsappConsented: boolean; emailHeld: boolean; emailConsented: boolean }): ChannelKind {
  if (input.whatsappEnabled && input.whatsappConsented) return 'whatsapp';
  if (input.emailHeld && input.emailConsented) return 'email';
  return 'in_app';
}
void (null as unknown as CorrelationSet | null);
