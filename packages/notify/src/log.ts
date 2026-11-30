import { ok, err, makeError } from '@fp/kernel';
import type { Result } from '@fp/kernel';
import type { PlatformStore } from '@fp/data';
import type { NotificationCategory } from './preferences.js';

export interface Notification {
  notificationId: string;
  recipient: { principalId?: import('@fp/kernel').PrincipalId; email?: string };
  category: NotificationCategory;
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
    category: row['category'] as NotificationCategory,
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

export async function deliveryLog(filter: { tenantId?: string; causedById?: string; limit: number }, store: PlatformStore): Promise<Result<Notification[]>> {
  if (typeof filter.limit !== 'number' || !Number.isInteger(filter.limit) || filter.limit < 1 || filter.limit > 1000) {
    return err(makeError({ class: 'validation', code: 'notify.invalid_limit', userMessage: 'Invalid limit.', operatorDetail: `deliveryLog limit ${String(filter.limit)} out of range 1..1000`, retryable: false }));
  }
  if (filter.causedById !== undefined) {
    if (typeof filter.causedById !== 'string' || filter.causedById.length < 1 || filter.causedById.length > 256) {
      return err(makeError({ class: 'validation', code: 'notify.invalid_limit', userMessage: 'Invalid limit.', operatorDetail: `causedById length ${String(filter.causedById?.length)} invalid`, retryable: false }));
    }
  }
  try {
    let sql = 'SELECT * FROM notifications WHERE 1=1';
    const params: unknown[] = [];
    let idx = 1;
    if (filter.tenantId !== undefined) {
      sql += ` AND tenant_id=$${idx}`;
      params.push(filter.tenantId);
      idx++;
    }
    if (filter.causedById !== undefined) {
      sql += ` AND caused_by_id=$${idx}`;
      params.push(filter.causedById);
      idx++;
    }
    sql += ` ORDER BY created_at DESC LIMIT $${idx}`;
    params.push(filter.limit);
    const res = await store.query<Record<string, unknown>>(sql, params);
    if (res.status === 'error') {
      return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: String(res.error.operatorDetail ?? res.error.code), retryable: true, cause: res.error }));
    }
    const list = res.value.map(mapRowToNotification);
    return ok(list);
  } catch (e) {
    return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: String((e as Error)?.message ?? String(e)), retryable: true, cause: e }));
  }
}

export { mapRowToNotification };
