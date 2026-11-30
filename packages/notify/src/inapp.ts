import { ok, err, makeError } from '@fp/kernel';
import type { Result, Clock } from '@fp/kernel';
import { asPrincipalId } from '@fp/kernel';
import type { PlatformStore } from '@fp/data';

export interface Notification {
  notificationId: string;
  recipient: { principalId?: import('@fp/kernel').PrincipalId; email?: string };
  category: import('./preferences.js').NotificationCategory;
  template: string;
  templateVersion: number;
  channel: 'email'|'in_app'|'both';
  state: 'queued'|'sent'|'bounced'|'complained'|'suppressed'|'read';
  causedBy?: { kind: string; id: string };
  createdAt: string;
  sentAt?: string;
}

function mapRowToNotification(row: Record<string, unknown>): Notification {
  const recipient: { principalId?: import('@fp/kernel').PrincipalId; email?: string } = {};
  if (row['recipient_principal_id']) recipient.principalId = String(row['recipient_principal_id']) as unknown as import('@fp/kernel').PrincipalId;
  if (row['recipient_email']) recipient.email = String(row['recipient_email']);
  const n: Notification = {
    notificationId: String((row as Record<string, unknown>)['notification_id'] ?? (row as Record<string, unknown>)['notificationId']),
    recipient,
    category: row['category'] as import('./preferences.js').NotificationCategory,
    template: String(row['template']),
    templateVersion: Number(row['template_version'] ?? row['templateVersion']),
    channel: row['channel'] as 'email'|'in_app'|'both',
    state: row['state'] as 'queued'|'sent'|'bounced'|'complained'|'suppressed'|'read',
    createdAt: row['created_at'] ? new Date(String(row['created_at'])).toISOString() : String(row['createdAt']),
  };
  if (row['caused_by_kind']) n.causedBy = { kind: String(row['caused_by_kind']), id: String(row['caused_by_id']) };
  if (row['sent_at']) n.sentAt = new Date(String(row['sent_at'])).toISOString();
  else if (row['sentAt']) n.sentAt = String(row['sentAt']);
  return n;
}

export async function listInApp(principalId: string, store: PlatformStore): Promise<Result<Notification[]>> {
  const v = asPrincipalId(principalId);
  if (v.status === 'error') {
    return err(makeError({ class: 'validation', code: 'notify.invalid_principal', userMessage: 'Invalid principal identifier.', operatorDetail: `listInApp invalid principalId ${principalId}`, retryable: false, cause: v.error }));
  }
  try {
    const res = await store.query<Record<string, unknown>>("SELECT * FROM notifications WHERE recipient_principal_id=$1 AND channel IN ('in_app','both') ORDER BY created_at DESC LIMIT 100", [principalId]);
    if (res.status === 'error') {
      return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: String(res.error.operatorDetail ?? res.error.code), retryable: true, cause: res.error }));
    }
    const list = res.value.map(mapRowToNotification);
    return ok(list);
  } catch (e) {
    return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: String((e as Error)?.message ?? String(e)), retryable: true, cause: e }));
  }
}

export async function markRead(
  notificationId: string,
  store: PlatformStore,
  clock: Clock,
  expectedPrincipalId?: string,
): Promise<Result<void>> {
  if (typeof notificationId !== 'string' || notificationId.length < 1 || notificationId.length > 128) {
    return err(makeError({ class: 'validation', code: 'notify.invalid_notificationId', userMessage: 'Invalid notification id.', operatorDetail: `markRead invalid notificationId length ${notificationId?.length ?? 0}`, retryable: false }));
  }
  // Ownership: a principal may only mark their own inbox read. Without this any
  // authenticated caller could flip any other person's read state by id (`NTF-02`).
  if (expectedPrincipalId !== undefined) {
    try {
      const owner = await store.query<Record<string, unknown>>('SELECT recipient_principal_id FROM notifications WHERE notification_id=$1', [notificationId]);
      if (owner.status === 'error') {
        return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: String(owner.error.operatorDetail ?? owner.error.code), retryable: true, cause: owner.error }));
      }
      if (owner.value.length > 0) {
        const actual = owner.value[0] === undefined ? null : (owner.value[0] as Record<string, unknown>)['recipient_principal_id'];
        if (actual !== null && actual !== undefined && String(actual) !== String(expectedPrincipalId)) {
          return err(
            makeError({ class: 'authorization', code: 'notify.not_owner', userMessage: 'Not your notification.', operatorDetail: `markRead principal mismatch for ${notificationId}`, retryable: false }),
          );
        }
      }
    } catch (e) {
      return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: String((e as Error)?.message ?? String(e)), retryable: true, cause: e }));
    }
  }
  try {
    const nowIso = clock.now().toISOString();
    const upd = await store.query<Record<string, unknown>>("UPDATE notifications SET state='read', read_at=$2 WHERE notification_id=$1 AND state IN ('queued','sent') AND channel IN ('in_app','both')", [notificationId, nowIso]);
    if (upd.status === 'error') {
      return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: String(upd.error.operatorDetail ?? upd.error.code), retryable: true, cause: upd.error }));
    }
    // If update affected rows, success (in-memory store returns updated rows, real PG returns rowCount via array length with RETURNING emulation)
    if (upd.value.length > 0) {
      return ok(undefined);
    }
    // rowCount 0 — check existence and state
    const sel = await store.query<Record<string, unknown>>('SELECT state, channel FROM notifications WHERE notification_id=$1', [notificationId]);
    if (sel.status === 'error') {
      return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: String(sel.error.operatorDetail ?? sel.error.code), retryable: true, cause: sel.error }));
    }
    if (sel.value.length === 0) {
      return err(makeError({ class: 'not_found', code: 'notify.notification_not_found', userMessage: 'Notification not found.', operatorDetail: `notification ${notificationId} not found`, retryable: false }));
    }
    const row = sel.value[0] as Record<string, unknown>;
    const state = String(row['state']);
    if (state === 'read') {
      return ok(undefined);
    }
    // suppressed, bounced, complained, etc — invalid state for read
    return err(makeError({ class: 'conflict', code: 'notify.invalid_state_for_read', userMessage: 'Notification cannot be marked read.', operatorDetail: `state ${state} invalid for read`, retryable: false }));
  } catch (e) {
    return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: String((e as Error)?.message ?? String(e)), retryable: true, cause: e }));
  }
}
