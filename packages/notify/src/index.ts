// tables: ./tables.sql
export const __tablesRef = './tables.sql';
import type { Clock, IdGenerator, PrincipalId, TenantId } from '@fp/kernel';
import type { PlatformStore } from '@fp/data';
import type { Identity } from '@fp/identity';
import type { Observability } from '@fp/observability';
import type { Result } from '@fp/kernel';
import type { NotificationInput, Notification } from './send.js';
import { sendNotification } from './send.js';
import { listInApp, markRead } from './inapp.js';
import { emitWebhook, redeliverWebhook } from './webhooks-deliver.js';
import type { WebhookEvent, WebhookDelivery } from './webhooks-deliver.js';
import { createSubscription, listSubscriptions, rotateSecret } from './subscriptions.js';
import { getPreferences, setPreferences } from './preferences.js';
import type { NotificationCategory } from './preferences.js';
import { MANDATORY_CATEGORIES } from './preferences.js';
import { deliveryLog } from './log.js';
import { signWebhook, verifyWebhook } from './webhooks-sign.js';
import type { EmailProvider } from './email.js';
import { fileSinkEmailProvider } from './email.js';
import type { ConsentResolver } from '@fp/kernel';
import type { WhatsAppProvider } from './whatsapp/provider.js';
import type { WhatsAppTemplateSend, WhatsAppSessionSend } from './whatsapp/templates.js';
import type { WhatsAppNumberHealth } from './whatsapp/health.js';
import { createWhatsappSubObject } from './whatsapp/channel.js';

export interface NotifyConfig {
  fromAddress: string;
  webhookRetrySchedule: number[];
  webhookToleranceSeconds: number;
  deadLetterAfterAttempts: number;
}

export interface Notify {
  send(n: NotificationInput): Promise<Result<Notification>>;
  inApp: { list(p: PrincipalId): Promise<Result<Notification[]>>; markRead(id: string, principal?: PrincipalId): Promise<Result<void>> };
  webhooks: { emit(e: WebhookEvent): Promise<Result<WebhookDelivery[]>>; redeliver(deliveryId: string): Promise<Result<WebhookDelivery>>; subscriptions: { create(t: TenantId, url: string, eventTypes: string[]): Promise<Result<{ subscriptionId: string; secret: string }>>; list(t: TenantId): Promise<Result<{ subscriptionId: string; url: string; eventTypes: string[] }[]>>; rotateSecret(subscriptionId: string): Promise<Result<{ secret: string }>> } };
  preferences: { get(p: PrincipalId): Promise<Result<Partial<Record<NotificationCategory, boolean>>>>; set(p: PrincipalId, m: Partial<Record<NotificationCategory, boolean>>): Promise<Result<void>> };
  deliveryLog(filter: { tenantId?: TenantId; causedById?: string; limit: number }): Promise<Result<Notification[]>>;
  whatsapp: { sendTemplate(req: WhatsAppTemplateSend): Promise<Result<Notification>>; sendSession(req: WhatsAppSessionSend): Promise<Result<Notification>>; health(numberId: string): Promise<Result<WhatsAppNumberHealth>> };
}

export function createNotify(cfg: NotifyConfig, deps: { clock: Clock; ids: IdGenerator; identity: Identity; obs: Observability; store: PlatformStore; email: EmailProvider; whatsapp?: WhatsAppProvider; consent: ConsentResolver }): Notify {
  if (typeof cfg.fromAddress !== 'string' || cfg.fromAddress.length < 6 || cfg.fromAddress.length > 254 || !/^[^@]+@[^@]+\.[^@]+$/.test(cfg.fromAddress)) {
    throw new RangeError('NotifyConfig fromAddress invalid');
  }
  if (!Array.isArray(cfg.webhookRetrySchedule) || cfg.webhookRetrySchedule.length < 1 || cfg.webhookRetrySchedule.length > 10) {
    throw new RangeError('NotifyConfig webhookRetrySchedule invalid');
  }
  for (const v of cfg.webhookRetrySchedule) {
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 100 || v > 3600000) {
      throw new RangeError('NotifyConfig webhookRetrySchedule entries must be integers 100..3600000');
    }
  }
  for (let i = 1; i < cfg.webhookRetrySchedule.length; i++) {
    if (cfg.webhookRetrySchedule[i]! <= cfg.webhookRetrySchedule[i-1]!) {
      throw new RangeError('NotifyConfig webhookRetrySchedule must be sorted ascending');
    }
  }
  if (typeof cfg.webhookToleranceSeconds !== 'number' || !Number.isInteger(cfg.webhookToleranceSeconds) || cfg.webhookToleranceSeconds < 60 || cfg.webhookToleranceSeconds > 3600) {
    throw new RangeError('NotifyConfig webhookToleranceSeconds invalid');
  }
  if (typeof cfg.deadLetterAfterAttempts !== 'number' || !Number.isInteger(cfg.deadLetterAfterAttempts) || cfg.deadLetterAfterAttempts < 1 || cfg.deadLetterAfterAttempts > 10) {
    throw new RangeError('NotifyConfig deadLetterAfterAttempts invalid');
  }
  if (cfg.deadLetterAfterAttempts !== cfg.webhookRetrySchedule.length) {
    throw new RangeError('deadLetterAfterAttempts must equal retry schedule length');
  }
  if (!deps.store || typeof (deps.store as unknown as { query: unknown }).query !== 'function' || typeof (deps.store as unknown as { tx: unknown }).tx !== 'function') {
    throw new RangeError('Notify deps store invalid');
  }
  if (!deps.email || typeof (deps.email as unknown as { send: unknown }).send !== 'function') {
    throw new RangeError('Notify deps email invalid');
  }
  const notify: Notify = {
    send: (n: NotificationInput) => sendNotification(n, { clock: deps.clock, ids: deps.ids, store: deps.store, identity: deps.identity, obs: deps.obs, email: deps.email }),
    inApp: {
      list: (p: PrincipalId) => listInApp(String(p), deps.store),
      markRead: (id: string, principal?: PrincipalId) =>
        markRead(id, deps.store, deps.clock, principal === undefined ? undefined : String(principal)),
    },
    webhooks: {
      emit: (e: WebhookEvent) => emitWebhook({ eventType: e.eventType, tenantId: String(e.tenantId), payload: e.payload, occurredAt: e.occurredAt }, { clock: deps.clock, ids: deps.ids, store: deps.store, obs: deps.obs, webhookRetrySchedule: cfg.webhookRetrySchedule, deadLetterAfterAttempts: cfg.deadLetterAfterAttempts }),
      redeliver: (deliveryId: string) => redeliverWebhook(deliveryId, { clock: deps.clock, ids: deps.ids, store: deps.store, obs: deps.obs, webhookRetrySchedule: cfg.webhookRetrySchedule, deadLetterAfterAttempts: cfg.deadLetterAfterAttempts }),
      subscriptions: {
        create: (t: TenantId, url: string, eventTypes: string[]) => createSubscription(String(t), url, eventTypes, deps.store, deps.ids, deps.clock),
        list: (t: TenantId) => listSubscriptions(String(t), deps.store),
        rotateSecret: (subscriptionId: string) => rotateSecret(subscriptionId, deps.store, deps.clock),
      },
    },
    preferences: {
      get: (p: PrincipalId) => getPreferences(String(p), deps.store),
      set: (p: PrincipalId, m: Partial<Record<NotificationCategory, boolean>>) => setPreferences(String(p), m, deps.store, deps.clock),
    },
    deliveryLog: (filter: { tenantId?: TenantId; causedById?: string; limit: number }) => {
      const f: { tenantId?: string; causedById?: string; limit: number } = { limit: filter.limit };
      if (filter.tenantId !== undefined) f.tenantId = String(filter.tenantId);
      if (filter.causedById !== undefined) f.causedById = filter.causedById;
      return deliveryLog(f, deps.store);
    },
    whatsapp: createWhatsappSubObject({ provider: deps.whatsapp, store: deps.store, clock: deps.clock, ids: deps.ids, obs: deps.obs, consent: deps.consent }),
  };
  return Object.freeze(notify);
}

export { LOGIN_TEMPLATE_IDS, LOGIN_TEMPLATE_REGISTRY } from './templates.login.js';
export type { LoginTemplateId } from './templates.login.js';
export { lookupTemplate } from './templates.js';
export type { NotificationInput, Notification } from './send.js';
export type { NotificationCategory } from './preferences.js';
export { MANDATORY_CATEGORIES } from './preferences.js';
export type { WebhookEvent, WebhookDelivery } from './webhooks-deliver.js';
export { signWebhook, verifyWebhook } from './webhooks-sign.js';
export type { EmailProvider } from './email.js';
export { fileSinkEmailProvider, createFileSinkEmailProvider } from './email.js';
export { createSmtpEmailProvider, createDualWriteEmailProvider, emailProviderFromEnv } from './smtp.js';
export type { SmtpConfig } from './smtp.js';
export { createHttpEmailProvider } from './http-email.js';
export type { HttpEmailConfig } from './http-email.js';
export { sweepAbandonedWebhookDeliveries, abandonedThresholdMs, WEBHOOK_RECOVERY_INTERVAL_MS, WEBHOOK_RECOVERY_BATCH } from './webhooks-recover.js';
export type { WebhookRecoveryOutcome } from './webhooks-recover.js';
export type { ChannelKind } from './whatsapp/channel.js';
export { WHATSAPP_TENANT_CHANNEL_ORDER_DEFAULT } from './whatsapp/channel.js';
export type { WhatsAppProvider, WhatsAppSendReceipt } from './whatsapp/provider.js';
export { fileSinkWhatsAppProvider, createFileSinkWhatsAppProvider } from './whatsapp/provider.js';
export type { WhatsAppTemplateCategory, WhatsAppTemplateDescriptor, WhatsAppTemplateSend, WhatsAppSessionSend } from './whatsapp/templates.js';
export type { WhatsAppTemplateStatus } from './whatsapp/registry.js';
export { registerTemplate, resolveTemplate, validateVariables } from './whatsapp/registry.js';
export type { WhatsAppNumberHealth } from './whatsapp/health.js';
export { CONSENT_REQUIRED_BY_CATEGORY } from './whatsapp/gating.js';
export { OPT_OUT_KEYWORDS, handleInboundOptOut } from './whatsapp/optout.js';
export { emitWhatsappUsage } from './whatsapp/metering.js';
export { metaCloudWhatsAppProvider, verifyMetaWebhookSignature, parseMetaInboundWebhook, metaGraphUrl } from './whatsapp/providers/meta.js';
export type { MetaWhatsAppConfig, MetaInboundMessage } from './whatsapp/providers/meta.js';
export * from './push.js';
export * from './quiet-hours.js';
export * from './inapp-read.js';
export * from './push-android.js';
