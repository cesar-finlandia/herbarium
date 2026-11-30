import { ok } from '@fp/kernel';
import type { Result, TenantId, Locale, ConsentRecord } from '@fp/kernel';
import type { ConsentResolver } from '@fp/kernel';
import type { Clock } from '@fp/kernel';

export const OPT_OUT_KEYWORDS: Readonly<Record<Locale, readonly string[]>> = {
  'es-PE': ['STOP', 'BAJA', 'NO', 'CANCELAR', 'DAR DE BAJA'],
  'en-US': ['STOP', 'UNSUBSCRIBE', 'CANCEL', 'OPT OUT', 'QUIT'],
};

export const WHATSAPP_OPT_OUT_MAX_BODY_CHARS = 256;

function normalized(body: string): string {
  return body.slice(0, WHATSAPP_OPT_OUT_MAX_BODY_CHARS).trim().toUpperCase();
}

export function isOptOutBody(body: string): boolean {
  const n = normalized(body);
  const all = [...OPT_OUT_KEYWORDS['es-PE'], ...OPT_OUT_KEYWORDS['en-US']];
  return all.includes(n);
}

export async function handleInboundOptOut(input: { tenantId: TenantId; fromE164: string; body: string; source: ConsentRecord['source']; consent: ConsentResolver; clock: Clock; purposes?: ConsentRecord['purpose'][] }): Promise<Result<void>> {
  if (!isOptOutBody(input.body)) return ok(undefined);
  const subjectRef = `tel:${input.fromE164}`;
  const purposes = input.purposes ?? ['marketing', 'service_reminder'];
  for (const purpose of purposes) {
    const granted = await input.consent.isGranted(input.tenantId, subjectRef, purpose);
    if (granted) {
      await input.consent.revoke(input.tenantId, subjectRef, purpose, input.source);
      break;
    }
  }
  void input.clock;
  return ok(undefined);
}
