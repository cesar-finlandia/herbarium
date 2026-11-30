import { ok, err, makeError } from '@fp/kernel';
import type { Result, Clock } from '@fp/kernel';
import { asPrincipalId } from '@fp/kernel';
import type { PlatformStore } from '@fp/data';

export type NotificationCategory = 'security'|'billing_failure'|'data_deletion'|'quota'|'run_checkpoint'|'run_complete'|'engagement'|'product_change'|'marketing';
export const MANDATORY_CATEGORIES = ['security','billing_failure','data_deletion'] as const;

const ALL_CATEGORIES: readonly NotificationCategory[] = ['security','billing_failure','data_deletion','quota','run_checkpoint','run_complete','engagement','product_change','marketing'] as const;
const ALL_SET = new Set<string>(ALL_CATEGORIES as readonly string[]);

function isValidPrincipal(principalId: string): boolean {
  const r = asPrincipalId(principalId);
  return r.status === 'ok';
}

export async function getPreferences(principalId: string, store: PlatformStore): Promise<Result<Partial<Record<NotificationCategory, boolean>>>> {
  if (!isValidPrincipal(principalId)) {
    return err(makeError({ class: 'validation', code: 'notify.invalid_principal', userMessage: 'Invalid principal identifier.', operatorDetail: `preferences.get invalid principalId ${principalId}`, retryable: false }));
  }
  try {
    const res = await store.query<{ category: string; enabled: boolean }>('SELECT category, enabled FROM notification_preferences WHERE principal_id=$1', [principalId]);
    if (res.status === 'error') {
      return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: String(res.error.operatorDetail ?? res.error.code), retryable: true, cause: res.error }));
    }
    const map: Partial<Record<NotificationCategory, boolean>> = {};
    // default true for all categories
    for (const cat of ALL_CATEGORIES) {
      (map as Record<string, boolean>)[cat] = true;
    }
    for (const row of res.value) {
      if (ALL_SET.has(row.category)) {
        (map as Record<string, boolean>)[row.category] = row.enabled;
      }
    }
    // force mandatory to true regardless of stored row
    for (const cat of MANDATORY_CATEGORIES) {
      (map as Record<string, boolean>)[cat] = true;
    }
    return ok(map);
  } catch (e) {
    return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: String((e as Error)?.message ?? String(e)), retryable: true, cause: e }));
  }
}

export async function setPreferences(principalId: string, m: Partial<Record<NotificationCategory, boolean>>, store: PlatformStore, clock: Clock): Promise<Result<void>> {
  if (!isValidPrincipal(principalId)) {
    return err(makeError({ class: 'validation', code: 'notify.invalid_principal', userMessage: 'Invalid principal identifier.', operatorDetail: `preferences.set invalid principalId ${principalId}`, retryable: false }));
  }
  if (m === null || typeof m !== 'object' || Array.isArray(m)) {
    return err(makeError({ class: 'validation', code: 'notify.invalid_preference', userMessage: 'Invalid preference.', operatorDetail: 'preferences.set m must be object', retryable: false }));
  }
  for (const [cat, enabled] of Object.entries(m as Record<string, unknown>)) {
    if (!ALL_SET.has(cat)) {
      return err(makeError({ class: 'validation', code: 'notify.invalid_preference', userMessage: 'Invalid preference.', operatorDetail: `invalid category ${cat}`, retryable: false }));
    }
    if (typeof enabled !== 'boolean') {
      return err(makeError({ class: 'validation', code: 'notify.invalid_preference', userMessage: 'Invalid preference.', operatorDetail: `enabled must be boolean for ${cat}`, retryable: false }));
    }
  }
  for (const k of Object.keys(m as Record<string, unknown>)) {
    if ((MANDATORY_CATEGORIES as readonly string[]).includes(k) && (m as Record<string, boolean>)[k as NotificationCategory] === false) {
      return err(makeError({ class: 'validation', code: 'notify.mandatory_category_cannot_be_disabled', userMessage: 'Security, billing failure and data deletion notifications cannot be disabled.', operatorDetail: `mandatory category ${k} cannot be disabled`, retryable: false }));
    }
  }
  try {
    for (const [cat, enabled] of Object.entries(m as Record<string, boolean>)) {
      const nowIso = clock.now().toISOString();
      const res = await store.query('INSERT INTO notification_preferences(principal_id, category, enabled, updated_at) VALUES ($1,$2,$3,$4) ON CONFLICT (principal_id, category) DO UPDATE SET enabled=$3, updated_at=$4', [principalId, cat, enabled, nowIso]);
      if (res.status === 'error') {
        return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: String(res.error.operatorDetail ?? res.error.code), retryable: true, cause: res.error }));
      }
    }
    return ok(undefined);
  } catch (e) {
    return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: String((e as Error)?.message ?? String(e)), retryable: true, cause: e }));
  }
}

export const preferences = {
  get: getPreferences,
  set: setPreferences,
};

export const get = getPreferences;
export const set = setPreferences;
