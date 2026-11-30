// @fp/identity visitor - the principal of an anonymous visitor of a public site (the clinic website assistant).
// Invariant: visitor traffic flows through the ordinary authorize path; the visitor principal has a real membership
// row with the viewer role and the ROLE_PERMISSIONS restriction. No bypass of authorize.
import { asVisitorSessionId } from '@fp/kernel';
import { makeError, ok, err } from '@fp/kernel';
import type { Result, Clock, IdGenerator, TenantId, PrincipalId, VisitorSessionId } from '@fp/kernel';
import type { Principal, Tenant } from './model.js';

export async function visitorPrincipal(
  sessionId: VisitorSessionId,
  deps: { clock: Clock; ids: IdGenerator; store: { query: (sql: string, params: unknown[]) => Promise<unknown[]> } },
): Promise<Result<{ principal: Principal; tenant: Tenant }>> {
  const validated = asVisitorSessionId(sessionId as string);
  if (validated.status === 'error') {
    return err(makeError({ class: 'validation', code: 'identity.invalid_visitor_session', userMessage: 'Invalid visitor session.', operatorDetail: validated.error.operatorDetail, retryable: false }));
  }
  // The whole session id goes into both derived ids. Truncating it (the first 16 or 12
  // characters of a ULID are dominated by its millisecond timestamp) let two sessions
  // started in the same instant share a tenant or a principal: a leak between visitors.
  // `visitor_` + a 26-character ULID is 34 characters, inside `TenantId`'s 64.
  const rawPop = (String(sessionId).split('_').pop() ?? String(sessionId)).toLowerCase();
  const tenantId = ('visitor_' + rawPop) as TenantId;
  let tenantRow: Record<string, unknown> | null = null;
  try {
    const rows = await deps.store.query('SELECT * FROM identity.tenants WHERE tenant_id = $1', [tenantId]);
    if (rows && rows.length > 0) tenantRow = rows[0] as Record<string, unknown>;
    if (!tenantRow) {
      await deps.store.query("INSERT INTO identity.tenants (tenant_id, kind, name, status, deletion_state, residency) VALUES ($1,'visitor','Visitor ' || $1,'active','none','unspecified')", [tenantId]);
      const r2 = await deps.store.query('SELECT * FROM identity.tenants WHERE tenant_id = $1', [tenantId]);
      tenantRow = r2 && r2.length > 0 ? (r2[0] as Record<string, unknown>) : { tenant_id: tenantId, kind: 'visitor', name: 'Visitor ' + tenantId, status: 'active', deletion_state: 'none', residency: 'unspecified', created_at: deps.clock.now().toISOString() };
    }
  } catch (e) {
    return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'visitorPrincipal: tenant lookup/insert failed ' + String(e), retryable: true }));
  }
  const principalId = ('visitor_' + rawPop) as PrincipalId;
  const email = 'visitor+' + String(sessionId) + '@visitor.invalid';
  let principalRow: Record<string, unknown> | null = null;
  try {
    const rows = await deps.store.query('SELECT * FROM identity.principals WHERE principal_id = $1', [principalId]);
    if (rows && rows.length > 0) principalRow = rows[0] as Record<string, unknown>;
    if (!principalRow) {
      await deps.store.query('INSERT INTO identity.principals (principal_id, kind, display_name, email, auth_method, status) VALUES ($1,\'visitor\',\'Visitor\',$2,\'anonymous\',\'active\')', [principalId, email]);
      const r2 = await deps.store.query('SELECT * FROM identity.principals WHERE principal_id = $1', [principalId]);
      principalRow = r2 && r2.length > 0 ? (r2[0] as Record<string, unknown>) : { principal_id: principalId, kind: 'visitor', display_name: 'Visitor', email, auth_method: 'anonymous', status: 'active' };
    }
  } catch (e) {
    return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'visitorPrincipal: principal lookup/insert failed ' + String(e), retryable: true }));
  }
  try {
    await deps.store.query('INSERT INTO identity.memberships (principal_id, tenant_id, role, granted_by, granted_at) VALUES ($1,$2,\'viewer\',$1,$3) ON CONFLICT DO NOTHING', [principalId, tenantId, deps.clock.now().toISOString()]);
  } catch (e) {
    return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'visitorPrincipal: membership insert failed ' + String(e), retryable: true }));
  }
  const createdAtRaw = (tenantRow as Record<string, unknown>).created_at ?? (tenantRow as Record<string, unknown>).createdAt ?? deps.clock.now().toISOString();
  let createdAtIso: string;
  if (createdAtRaw instanceof Date) createdAtIso = (createdAtRaw as Date).toISOString();
  else if (typeof createdAtRaw === 'string') { const d = new Date(createdAtRaw as string); createdAtIso = isNaN(d.getTime()) ? String(createdAtRaw) : d.toISOString(); } else createdAtIso = deps.clock.now().toISOString();
  const tenant: Tenant = {
    tenantId: ((tenantRow as Record<string, unknown>).tenant_id ?? (tenantRow as Record<string, unknown>).tenantId ?? tenantId) as TenantId,
    kind: 'visitor',
    name: ((tenantRow as Record<string, unknown>).name as string) ?? 'Visitor ' + tenantId,
    status: ((tenantRow as Record<string, unknown>).status as Tenant['status']) ?? 'active',
    createdAt: createdAtIso,
    deletionState: ((tenantRow as Record<string, unknown>).deletion_state ?? (tenantRow as Record<string, unknown>).deletionState ?? 'none') as Tenant['deletionState'],
    residency: ((tenantRow as Record<string, unknown>).residency as Tenant['residency']) ?? 'unspecified',
  };
  const principal: Principal = {
    principalId: ((principalRow as Record<string, unknown>).principal_id ?? (principalRow as Record<string, unknown>).principalId ?? principalId) as PrincipalId,
    kind: 'visitor',
    displayName: ((principalRow as Record<string, unknown>).display_name ?? (principalRow as Record<string, unknown>).displayName ?? 'Visitor') as string,
    email: ((principalRow as Record<string, unknown>).email as string) ?? email,
    authMethod: 'anonymous',
    status: 'active',
  };
  return ok({ principal, tenant });
}
