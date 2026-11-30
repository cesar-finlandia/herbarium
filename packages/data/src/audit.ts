// audit_events never swept by retention.ts; contractual_7y explicit truncate only
// append-only audit log - immutability enforced via rls.sql revokes (see platform-store docs)
import type { Result } from '@fp/kernel';
import { ok, err, makeError, redact } from '@fp/kernel';
import type { Clock, IdGenerator, PrincipalId, TenantId } from '@fp/kernel';
import postgres from 'postgres';
import { createPlatformStore } from './platform-store.js';

export interface AuditEvent {
  eventId: string;
  actor: PrincipalId;
  impersonationOrigin?: PrincipalId;
  action: string;
  target: { kind: string; id: string };
  tenantId: TenantId;
  beforeSummary?: string;
  afterSummary?: string;
  occurredAt: string;
  sourceSurface: 'web' | 'api' | 'worker' | 'admin' | 'cli';
}

export type AuditEventInput = Omit<AuditEvent, 'eventId' | 'occurredAt'>;

const ACTION_RE = /^[a-z_]+(\.[a-z_]+)+$/;
const TENANT_RE = /^[a-z0-9][a-z0-9_-]{2,63}$/;
const SOURCE_SURFACES = new Set(['web', 'api', 'worker', 'admin', 'cli']);

export async function audit(
  pool: ReturnType<typeof postgres>,
  clock: Clock,
  ids: IdGenerator,
  e: AuditEventInput,
): Promise<Result<void>> {
  if (typeof e.action !== 'string' || e.action.length < 1 || e.action.length > 128 || !ACTION_RE.test(e.action)) {
    return err(
      makeError({
        class: 'validation',
        code: 'data.invalid_audit_action',
        userMessage: 'Invalid audit action.',
        operatorDetail: `audit: invalid action ${String(e.action)}`,
        retryable: false,
      }),
    );
  }
  if (!SOURCE_SURFACES.has(e.sourceSurface as string)) {
    return err(
      makeError({
        class: 'validation',
        code: 'data.invalid_audit_action',
        userMessage: 'Invalid audit action.',
        operatorDetail: `audit: invalid sourceSurface ${String(e.sourceSurface)}`,
        retryable: false,
      }),
    );
  }
  const tenantStr = e.tenantId as unknown as string;
  if (typeof tenantStr !== 'string' || !TENANT_RE.test(tenantStr)) {
    return err(
      makeError({
        class: 'validation',
        code: 'data.invalid_tenant_id',
        userMessage: 'Invalid tenant.',
        operatorDetail: `audit: invalid tenantId ${String(tenantStr)}`,
        retryable: false,
      }),
    );
  }
  if (!e.target || typeof e.target.kind !== 'string' || e.target.kind.length < 1 || e.target.kind.length > 64) {
    return err(
      makeError({
        class: 'validation',
        code: 'data.invalid_audit_action',
        userMessage: 'Invalid audit action.',
        operatorDetail: `audit: invalid target kind length`,
        retryable: false,
      }),
    );
  }
  if (typeof e.target.id !== 'string' || e.target.id.length < 1 || e.target.id.length > 256) {
    return err(
      makeError({
        class: 'validation',
        code: 'data.invalid_audit_action',
        userMessage: 'Invalid audit action.',
        operatorDetail: `audit: invalid target id length`,
        retryable: false,
      }),
    );
  }

  let beforeSummary: string | null = null;
  let afterSummary: string | null = null;

  if (typeof e.beforeSummary === 'string') {
    let s = e.beforeSummary.slice(0, 1000);
    try {
      const res = redact(s, { classes: ['pii_email', 'pii_phone'], mode: 'remove', detectors: ['email', 'phone'] });
      if (typeof res.output === 'string') s = res.output;
      else if (res.output !== undefined && res.output !== null) s = String(res.output);
    } catch {}
    beforeSummary = s;
  }
  if (typeof e.afterSummary === 'string') {
    let s = e.afterSummary.slice(0, 1000);
    try {
      const res = redact(s, { classes: ['pii_email', 'pii_phone'], mode: 'remove', detectors: ['email', 'phone'] });
      if (typeof res.output === 'string') s = res.output;
      else if (res.output !== undefined && res.output !== null) s = String(res.output);
    } catch {}
    afterSummary = s;
  }

  const eventId = ids.next('evt');
  const occurredAt = clock.now().toISOString();

  const store = createPlatformStore(pool);
  const result = await store.query(
    'INSERT INTO audit_events(event_id,actor,impersonation_origin,action,target_kind,target_id,tenant_id,before_summary,after_summary,occurred_at,source_surface) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
    [
      eventId,
      e.actor as unknown as string,
      (e.impersonationOrigin as unknown as string) ?? null,
      e.action,
      e.target.kind,
      e.target.id,
      tenantStr,
      beforeSummary,
      afterSummary,
      occurredAt,
      e.sourceSurface,
    ],
  );
  if (result.status === 'error') return result as unknown as Result<void>;
  if ((result as { status: string }).status === 'degraded') return result as unknown as Result<void>;
  return ok(undefined);
}
