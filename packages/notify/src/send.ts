import { ok, err, makeError } from '@fp/kernel';
import type { Result, Clock, IdGenerator, PrincipalId } from '@fp/kernel';
import type { PlatformStore } from '@fp/data';
import type { Identity } from '@fp/identity';
import type { Observability } from '@fp/observability';
import type { EmailProvider } from './email.js';
import type { NotificationCategory } from './preferences.js';
import { MANDATORY_CATEGORIES } from './preferences.js';
import { render, lookupTemplate } from './templates.js';

export interface NotificationInput {
  notificationId: string;
  recipient: { principalId?: PrincipalId; email?: string };
  category: NotificationCategory;
  template: string;
  templateVersion: number;
  variables: Record<string, unknown>;
  channel: 'email' | 'in_app' | 'both';
  causedBy?: { kind: 'run' | 'charge' | 'engagement' | 'deletion' | 'checkpoint'; id: string };
}

export interface Notification {
  notificationId: string;
  recipient: { principalId?: PrincipalId; email?: string };
  category: NotificationCategory;
  template: string;
  templateVersion: number;
  channel: 'email' | 'in_app' | 'both';
  state: 'queued' | 'sent' | 'bounced' | 'complained' | 'suppressed' | 'read';
  causedBy?: { kind: string; id: string };
  createdAt: string;
  sentAt?: string;
}

const NOTIFICATION_ID_REGEX = /^[a-z0-9][a-z0-9_-]{1,127}$/;
const VALID_CATEGORIES: readonly NotificationCategory[] = ['security','billing_failure','data_deletion','quota','run_checkpoint','run_complete','engagement','product_change','marketing'] as const;
const VALID_CATEGORIES_SET = new Set<string>(VALID_CATEGORIES as readonly string[]);
const VALID_CHANNELS = new Set<string>(['email','in_app','both']);

function mapRowToNotification(row: Record<string, unknown>): Notification {
  const recipient: { principalId?: PrincipalId; email?: string } = {};
  if (row['recipient_principal_id']) recipient.principalId = String(row['recipient_principal_id']) as unknown as PrincipalId;
  if (row['recipient_email']) recipient.email = String(row['recipient_email']);
  const n: Notification = {
    notificationId: String((row as Record<string, unknown>)['notification_id'] ?? row['notificationId']),
    recipient,
    category: row['category'] as NotificationCategory,
    template: String(row['template']),
    templateVersion: Number(row['template_version'] ?? row['templateVersion']),
    channel: row['channel'] as 'email'|'in_app'|'both',
    state: row['state'] as 'queued'|'sent'|'bounced'|'complained'|'suppressed'|'read',
    createdAt: row['created_at'] ? new Date(String(row['created_at'])).toISOString() : String(row['createdAt']),
  };
  if (row['caused_by_kind']) n.causedBy = { kind: String(row['caused_by_kind']), id: String(row['caused_by_id']) };
  else if ((row as Record<string, unknown>)['causedBy']) {
    const cb = (row as Record<string, unknown>)['causedBy'] as { kind: string; id: string };
    if (cb && cb.kind) n.causedBy = { kind: String(cb.kind), id: String(cb.id) };
  }
  if (row['sent_at']) n.sentAt = new Date(String(row['sent_at'])).toISOString();
  else if ((row as Record<string, unknown>)['sentAt']) n.sentAt = String((row as Record<string, unknown>)['sentAt']);
  return n;
}

export async function sendNotification(
  input: NotificationInput,
  deps: { clock: Clock; ids: IdGenerator; store: PlatformStore; identity: Identity; obs: Observability; email: EmailProvider },
): Promise<Result<Notification>> {
  try {
    // Step 1: validate notificationId
    if (typeof input.notificationId !== 'string' || input.notificationId.length < 1 || input.notificationId.length > 128 || !NOTIFICATION_ID_REGEX.test(input.notificationId)) {
      return err(makeError({ class: 'validation', code: 'notify.invalid_notificationId', userMessage: 'Invalid notification id.', operatorDetail: `invalid notificationId ${String(input.notificationId)}`, retryable: false }));
    }
    // Step 2: category
    if (typeof input.category !== 'string' || !VALID_CATEGORIES_SET.has(input.category)) {
      return err(makeError({ class: 'validation', code: 'notify.invalid_category', userMessage: 'Invalid category.', operatorDetail: `invalid category ${String(input.category)}`, retryable: false }));
    }
    // Step 3: template known
    const registryEntry = lookupTemplate(input.template);
    if (!registryEntry) {
      return err(makeError({ class: 'validation', code: 'notify.unknown_template', userMessage: 'Unknown template.', operatorDetail: `unknown template ${String(input.template)}`, retryable: false }));
    }
    // Step 4: templateVersion
    if (typeof input.templateVersion !== 'number' || !Number.isInteger(input.templateVersion) || input.templateVersion < 1) {
      return err(makeError({ class: 'validation', code: 'notify.template_version_mismatch', userMessage: 'Template version mismatch.', operatorDetail: `expected ${registryEntry.version} got ${String(input.templateVersion)}`, retryable: false }));
    }
    if (registryEntry.version !== input.templateVersion) {
      return err(makeError({ class: 'validation', code: 'notify.template_version_mismatch', userMessage: 'Template version mismatch.', operatorDetail: `expected ${registryEntry.version} got ${input.templateVersion}`, retryable: false }));
    }
    // Step 5: channel
    if (typeof input.channel !== 'string' || !VALID_CHANNELS.has(input.channel)) {
      return err(makeError({ class: 'validation', code: 'notify.invalid_channel', userMessage: 'Invalid channel.', operatorDetail: `invalid channel ${String(input.channel)}`, retryable: false }));
    }
    // Step 6: recipient
    if (!input.recipient || (input.recipient.principalId == null && (input.recipient.email == null || String(input.recipient.email).trim().length === 0))) {
      return err(makeError({ class: 'validation', code: 'notify.missing_recipient', userMessage: 'Recipient required.', operatorDetail: 'missing recipient', retryable: false }));
    }
    // Step 7: variables object not array
    if (input.variables === null || typeof input.variables !== 'object' || Array.isArray(input.variables)) {
      return err(makeError({ class: 'validation', code: 'notify.invalid_variables', userMessage: 'Invalid variables.', operatorDetail: 'variables must be object', retryable: false }));
    }

    // Steps 8-14 inside transaction
    let txResult: Result<Notification>;
    let rendered: { subject: string; html: string; text: string } | null = null;
    let tenantId: string | null = null;
    let recipientEmail: string | null = null;
    try {
      txResult = await deps.store.tx(async (txStore) => {
        // idempotency check
        try {
          const existingRes = await txStore.query<Record<string, unknown>>('SELECT * FROM notifications WHERE notification_id=$1', [input.notificationId]);
          if (existingRes.status === 'error') {
            return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: String(existingRes.error.operatorDetail ?? existingRes.error.code), retryable: true, cause: existingRes.error })) as Result<Notification>;
          }
          if (existingRes.value.length > 0) {
            return ok(mapRowToNotification(existingRes.value[0] as Record<string, unknown>));
          }
        } catch (e) {
          return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: String((e as Error)?.message ?? String(e)), retryable: true, cause: e })) as Result<Notification>;
        }

        // Resolve tenant and recipientEmail
        const principalIdStr = input.recipient.principalId ? String(input.recipient.principalId) : null;
        if (principalIdStr) {
          try {
            const tenantRes = await txStore.query<Record<string, unknown>>('SELECT tenant_id FROM identity.memberships WHERE principal_id=$1 LIMIT 1', [principalIdStr]);
            if (tenantRes.status === 'ok' && tenantRes.value.length > 0) {
              const t = (tenantRes.value[0] as Record<string, unknown>)['tenant_id'] ?? (tenantRes.value[0] as Record<string, unknown>)['tenantId'];
              if (t) tenantId = String(t);
            }
          } catch {}
          // also try principals table for tenant fallback not needed
        }
        if (input.recipient.email) {
          recipientEmail = String(input.recipient.email).toLowerCase();
        } else if (principalIdStr) {
          try {
            const emailRes = await txStore.query<Record<string, unknown>>('SELECT email FROM identity.principals WHERE principal_id=$1', [principalIdStr]);
            if (emailRes.status === 'ok' && emailRes.value.length > 0) {
              const e = (emailRes.value[0] as Record<string, unknown>)['email'];
              if (e) recipientEmail = String(e).toLowerCase();
            }
          } catch {}
        }

        if ((input.channel === 'email' || input.channel === 'both') && recipientEmail === null) {
          return err(makeError({ class: 'validation', code: 'notify.missing_email_for_channel', userMessage: 'Email required for channel.', operatorDetail: 'missing email for email channel', retryable: false })) as Result<Notification>;
        }

        // Preference check
        if (principalIdStr) {
          try {
            const prefRes = await txStore.query<{ enabled: boolean }>('SELECT enabled FROM notification_preferences WHERE principal_id=$1 AND category=$2', [principalIdStr, input.category]);
            if (prefRes.status === 'ok' && prefRes.value.length > 0) {
              const enabled = (prefRes.value[0] as Record<string, unknown>)['enabled'];
              if (enabled === false && !(MANDATORY_CATEGORIES as readonly string[]).includes(input.category)) {
                const nowIso = deps.clock.now().toISOString();
                const suppressedRow: Record<string, unknown> = {
                  notification_id: input.notificationId,
                  tenant_id: tenantId,
                  recipient_principal_id: principalIdStr,
                  recipient_email: recipientEmail,
                  category: input.category,
                  template: input.template,
                  template_version: input.templateVersion,
                  variables_json: JSON.stringify(input.variables),
                  channel: input.channel,
                  state: 'suppressed',
                  caused_by_kind: input.causedBy?.kind ?? null,
                  caused_by_id: input.causedBy?.id ?? null,
                  created_at: nowIso,
                  sent_at: null,
                };
                // Insert suppressed
                try {
                  const ins = await txStore.query('INSERT INTO notifications(notification_id, tenant_id, recipient_principal_id, recipient_email, category, template, template_version, variables_json, channel, state, caused_by_kind, caused_by_id, created_at, sent_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)', [input.notificationId, tenantId, principalIdStr, recipientEmail, input.category, input.template, input.templateVersion, JSON.stringify(input.variables), input.channel, 'suppressed', input.causedBy?.kind ?? null, input.causedBy?.id ?? null, nowIso, null]);
                  if (ins.status === 'error') {
                    const code = ins.error.code;
                    const detail = ins.error.operatorDetail ?? '';
                    if (code === '23505' || detail.includes('23505') || detail.includes('duplicate') || detail.includes('unique')) {
                      const existingRes2 = await txStore.query<Record<string, unknown>>('SELECT * FROM notifications WHERE notification_id=$1', [input.notificationId]);
                      if (existingRes2.status === 'ok' && existingRes2.value.length > 0) return ok(mapRowToNotification(existingRes2.value[0] as Record<string, unknown>));
                    }
                    return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: String(ins.error.operatorDetail ?? ins.error.code), retryable: true, cause: ins.error })) as Result<Notification>;
                  }
                } catch (e) {
                  const msg = String((e as Error)?.message ?? String(e));
                  if (msg.includes('23505') || msg.includes('duplicate')) {
                    try {
                      const existingRes2 = await txStore.query<Record<string, unknown>>('SELECT * FROM notifications WHERE notification_id=$1', [input.notificationId]);
                      if (existingRes2.status === 'ok' && existingRes2.value.length > 0) return ok(mapRowToNotification(existingRes2.value[0] as Record<string, unknown>));
                    } catch {}
                  }
                  return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: msg, retryable: true, cause: e })) as Result<Notification>;
                }
                const rec: { principalId?: PrincipalId; email?: string } = {};
                if (input.recipient.principalId) rec.principalId = input.recipient.principalId;
                const em = recipientEmail ?? input.recipient.email;
                if (em) rec.email = em;
                const suppressed: Notification = {
                  notificationId: input.notificationId,
                  recipient: rec,
                  category: input.category,
                  template: input.template,
                  templateVersion: input.templateVersion,
                  channel: input.channel,
                  state: 'suppressed',
                  createdAt: nowIso,
                  ...(input.causedBy ? { causedBy: { kind: input.causedBy.kind, id: input.causedBy.id } } : {}),
                };
                return ok(suppressed);
              }
            }
          } catch {}
        }

        // Suppression check bounced/complained
        if (recipientEmail !== null && (input.channel === 'email' || input.channel === 'both') && !(MANDATORY_CATEGORIES as readonly string[]).includes(input.category)) {
          try {
            const supRes = await txStore.query<Record<string, unknown>>('SELECT 1 FROM notifications WHERE recipient_email=$1 AND state IN (\'bounced\',\'complained\') LIMIT 1', [recipientEmail]);
            if (supRes.status === 'ok' && supRes.value.length > 0) {
              const nowIso = deps.clock.now().toISOString();
              try {
                const ins2 = await txStore.query('INSERT INTO notifications(notification_id, tenant_id, recipient_principal_id, recipient_email, category, template, template_version, variables_json, channel, state, caused_by_kind, caused_by_id, created_at, sent_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)', [input.notificationId, tenantId, principalIdStr, recipientEmail, input.category, input.template, input.templateVersion, JSON.stringify(input.variables), input.channel, 'suppressed', input.causedBy?.kind ?? null, input.causedBy?.id ?? null, nowIso, null]);
                if (ins2.status === 'error') {
                  const code = ins2.error.code;
                  const detail = ins2.error.operatorDetail ?? '';
                  if (code === '23505' || detail.includes('23505') || detail.includes('duplicate')) {
                    const existingRes2 = await txStore.query<Record<string, unknown>>('SELECT * FROM notifications WHERE notification_id=$1', [input.notificationId]);
                    if (existingRes2.status === 'ok' && existingRes2.value.length > 0) return ok(mapRowToNotification(existingRes2.value[0] as Record<string, unknown>));
                  }
                  return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: String(ins2.error.operatorDetail ?? ins2.error.code), retryable: true, cause: ins2.error })) as Result<Notification>;
                }
              } catch (e) {
                const msg = String((e as Error)?.message ?? String(e));
                if (msg.includes('23505') || msg.includes('duplicate')) {
                  try {
                    const existingRes2 = await txStore.query<Record<string, unknown>>('SELECT * FROM notifications WHERE notification_id=$1', [input.notificationId]);
                    if (existingRes2.status === 'ok' && existingRes2.value.length > 0) return ok(mapRowToNotification(existingRes2.value[0] as Record<string, unknown>));
                  } catch {}
                }
                return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: msg, retryable: true, cause: e })) as Result<Notification>;
              }
              const rec2: { principalId?: PrincipalId; email?: string } = {};
              if (input.recipient.principalId) rec2.principalId = input.recipient.principalId;
              const em2 = recipientEmail ?? input.recipient.email;
              if (em2) rec2.email = em2;
              const suppressed2: Notification = {
                notificationId: input.notificationId,
                recipient: rec2,
                category: input.category,
                template: input.template,
                templateVersion: input.templateVersion,
                channel: input.channel,
                state: 'suppressed',
                createdAt: nowIso,
                ...(input.causedBy ? { causedBy: { kind: input.causedBy.kind, id: input.causedBy.id } } : {}),
              };
              return ok(suppressed2);
            }
          } catch {}
        }

        // Render template
        const renderRes = render(input.template, input.templateVersion, input.variables, tenantId ? { accentHex: '#4f46e5' } : undefined);
        if (renderRes.status === 'error') {
          return err(renderRes.error) as Result<Notification>;
        }
        if (renderRes.status !== 'ok') {
          return err(makeError({ class: 'validation', code: 'notify.template_render_failed', userMessage: 'Template render failed.', operatorDetail: 'render failed', retryable: false })) as Result<Notification>;
        }
        rendered = renderRes.value;

        // Insert queued row
        const createdAt = deps.clock.now().toISOString();
        try {
          const ins = await txStore.query('INSERT INTO notifications(notification_id, tenant_id, recipient_principal_id, recipient_email, category, template, template_version, variables_json, channel, state, caused_by_kind, caused_by_id, created_at, sent_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)', [input.notificationId, tenantId, principalIdStr, recipientEmail, input.category, input.template, input.templateVersion, JSON.stringify(input.variables), input.channel, 'queued', input.causedBy?.kind ?? null, input.causedBy?.id ?? null, createdAt, null]);
          if (ins.status === 'error') {
            const code = ins.error.code;
            const detail = ins.error.operatorDetail ?? '';
            if (code === '23505' || detail.includes('23505') || detail.includes('duplicate') || detail.includes('unique') || code === 'data.conflict') {
              const existingRes = await txStore.query<Record<string, unknown>>('SELECT * FROM notifications WHERE notification_id=$1', [input.notificationId]);
              if (existingRes.status === 'ok' && existingRes.value.length > 0) return ok(mapRowToNotification(existingRes.value[0] as Record<string, unknown>));
            }
            // map conflict still return idempotent select
            if (String(code).includes('conflict')) {
              try {
                const existingRes = await txStore.query<Record<string, unknown>>('SELECT * FROM notifications WHERE notification_id=$1', [input.notificationId]);
                if (existingRes.status === 'ok' && existingRes.value.length > 0) return ok(mapRowToNotification(existingRes.value[0] as Record<string, unknown>));
              } catch {}
            }
            return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: String(ins.error.operatorDetail ?? ins.error.code), retryable: true, cause: ins.error })) as Result<Notification>;
          }
        } catch (e) {
          const msg = String((e as Error)?.message ?? String(e));
          if (msg.includes('23505') || msg.includes('duplicate') || msg.includes('conflict')) {
            try {
              const existingRes = await txStore.query<Record<string, unknown>>('SELECT * FROM notifications WHERE notification_id=$1', [input.notificationId]);
              if (existingRes.status === 'ok' && existingRes.value.length > 0) return ok(mapRowToNotification(existingRes.value[0] as Record<string, unknown>));
            } catch {}
          }
          return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: msg, retryable: true, cause: e })) as Result<Notification>;
        }

        const queuedRec: { principalId?: PrincipalId; email?: string } = {};
        if (input.recipient.principalId) queuedRec.principalId = input.recipient.principalId;
        const qEmail = recipientEmail ?? input.recipient.email;
        if (qEmail) queuedRec.email = qEmail;
        const queued: Notification = {
          notificationId: input.notificationId,
          recipient: queuedRec,
          category: input.category,
          template: input.template,
          templateVersion: input.templateVersion,
          channel: input.channel,
          state: 'queued',
          createdAt,
          ...(input.causedBy ? { causedBy: { kind: input.causedBy.kind, id: input.causedBy.id } } : {}),
        };
        return ok(queued);
      });
    } catch (e) {
      return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: String((e as Error)?.message ?? String(e)), retryable: true, cause: e }));
    }

    if (!txResult) {
      return err(makeError({ class: 'internal', code: 'notify.db_unavailable', userMessage: 'Temporary storage error.', operatorDetail: 'tx returned undefined', retryable: true }));
    }
    if (txResult.status === 'error') {
      return txResult;
    }
    let notification = txResult.value;

    // Emit log (swallowed)
    try {
      const log = deps.obs.logPort({ traceId: ('ntf_' + input.notificationId) as unknown as import('@fp/kernel').TraceId, releaseVersion: '0.1.0' } as unknown as import('@fp/kernel').CorrelationSet);
      // info signature may be (msg, fields) or (fields)
      try {
        (log as unknown as { info: (a: string, b: unknown) => void }).info('notify.send', { notificationId: input.notificationId, category: input.category, channel: input.channel, state: notification.state });
      } catch {
        try { (log as unknown as { info: (o: unknown) => void }).info({ msg: 'notify.send', notificationId: input.notificationId } as unknown as never); } catch {}
      }
    } catch {}

    // If suppressed or already terminal, return immediately (idempotency — do not re-send)
    if (notification.state === 'suppressed' || notification.state === 'sent' || notification.state === 'bounced' || notification.state === 'complained' || notification.state === 'read') {
      return ok(notification);
    }

    // Ensure we have rendered content for email path if not already rendered (idempotent existing case)
    if ((input.channel === 'email' || input.channel === 'both') && !rendered) {
      const rr = render(input.template, input.templateVersion, input.variables);
      if (rr.status === 'ok') rendered = rr.value;
    }

    // After-commit deliveries
    // in_app / both
    if (input.channel === 'in_app' || input.channel === 'both') {
      try {
        const sentAt = deps.clock.now().toISOString();
        const upd = await deps.store.query("UPDATE notifications SET state='sent', sent_at=$2 WHERE notification_id=$1", [input.notificationId, sentAt]);
        // even if upd error, keep queued but return ok per NTF-N1
        if (upd.status !== 'error') {
          notification = { ...notification, state: 'sent', sentAt };
        }
      } catch {}
    }
    // email / both
    if (input.channel === 'email' || input.channel === 'both') {
      if (!recipientEmail) {
        // recipientEmail may be null if we returned existing notification; resolve from notification value
        recipientEmail = notification.recipient.email ? String(notification.recipient.email).toLowerCase() : null;
      }
      if (recipientEmail && rendered) {
        let emailResult: Result<{ providerId: string } >;
        try {
          emailResult = await deps.email.send({ to: recipientEmail, subject: rendered.subject, html: rendered.html, text: rendered.text });
        } catch (e) {
          emailResult = err(makeError({ class: 'upstream_unavailable', code: 'notify.email_transport_threw', userMessage: 'Failed to send email.', operatorDetail: String(e), retryable: true, cause: e }));
        }
        if (emailResult.status === 'ok') {
          try {
            const sentAt = deps.clock.now().toISOString();
            await deps.store.query("UPDATE notifications SET state='sent', sent_at=$2 WHERE notification_id=$1", [input.notificationId, sentAt]);
            notification = { ...notification, state: 'sent', sentAt };
          } catch {}
        } else if (emailResult.status === 'error') {
          const code = emailResult.error.code;
          if (code === 'notify.bounced') {
            try {
              const bouncedAt = deps.clock.now().toISOString();
              await deps.store.query("UPDATE notifications SET state='bounced', bounced_at=$2 WHERE notification_id=$1", [input.notificationId, bouncedAt]);
            } catch {}
            notification = { ...notification, state: 'bounced' };
          } else if (code === 'notify.complained') {
            try {
              const complainedAt = deps.clock.now().toISOString();
              await deps.store.query("UPDATE notifications SET state='complained', complained_at=$2 WHERE notification_id=$1", [input.notificationId, complainedAt]);
            } catch {}
            notification = { ...notification, state: 'complained' };
          } else {
            try {
              deps.obs.metrics.counter('provider.failure', 1, { provider: 'email', error_code: code ?? 'unknown' });
            } catch {}
            // keep queued state per NTF-N1
            // Ensure notification state remains queued if it was queued before
            if (notification.state !== 'sent') {
              notification = { ...notification, state: 'queued' };
            }
          }
        }
      } else if (!rendered) {
        // render failed? keep queued
      }
    }

    return ok(notification);
  } catch (e) {
    return err(makeError({ class: 'internal', code: 'notify.internal', userMessage: 'Internal error.', operatorDetail: String((e as Error)?.message ?? String(e)), retryable: false, cause: e }));
  }
}
