import { ok, err, makeError } from '@fp/kernel';
import type { Result, TenantId, PrincipalId, ConsentPurpose } from '@fp/kernel';
import type { NotificationCategory } from '../preferences.js';
import { MANDATORY_CATEGORIES } from '../preferences.js';
import type { WhatsAppTemplateCategory } from './templates.js';
import type { ConsentResolver } from '@fp/kernel';
import type { PlatformStore } from '@fp/data';

export const CONSENT_REQUIRED_BY_CATEGORY: Readonly<Record<WhatsAppTemplateCategory, ConsentPurpose>> = {
  utility: 'service_reminder',
  marketing: 'marketing',
  authentication: 'service_reminder',
  service: 'service_reminder',
};

export async function gateWhatsappSend(input: {
  tenantId: TenantId;
  subjectRef: string;
  notificationCategory: NotificationCategory;
  templateCategory: WhatsAppTemplateCategory;
  principalId?: PrincipalId;
  store: PlatformStore;
  consent: ConsentResolver;
}): Promise<Result<ConsentPurpose>> {
  if (input.principalId !== undefined) {
    try {
      const pref = await input.store.query<Record<string, unknown>>('SELECT enabled FROM notification_preferences WHERE principal_id=$1 AND category=$2', [String(input.principalId), input.notificationCategory]);
      if (pref.status === 'ok' && pref.value.length > 0) {
        const enabled = (pref.value[0] as Record<string, unknown>).enabled;
        if (enabled === false && !(MANDATORY_CATEGORIES as readonly string[]).includes(input.notificationCategory)) {
          return err(makeError({ class: 'authorization', code: 'notify.preference_suppressed', userMessage: 'Recipient preferences suppress this message.', operatorDetail: 'preference gate', retryable: false }));
        }
      }
    } catch {}
  }
  const purpose = CONSENT_REQUIRED_BY_CATEGORY[input.templateCategory];
  const granted = await input.consent.isGranted(input.tenantId, input.subjectRef, purpose);
  if (!granted) {
    try {
      await input.store.query('INSERT INTO notifications(notification_id, tenant_id, category, template, state, created_at) VALUES ($1,$2,$3,$4,$5,$6)', [`suppressed-${Date.now()}`, String(input.tenantId), input.notificationCategory, 'whatsapp', 'suppressed', new Date().toISOString()]);
    } catch {}
    return err(makeError({ class: 'authorization', code: 'notify.consent_absent', userMessage: 'Required consent is absent for this message.', operatorDetail: `consent ${purpose}`, retryable: false }));
  }
  return ok(purpose);
}
