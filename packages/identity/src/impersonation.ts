// @fp/identity impersonation — WU-10 Alg-10
import { asTenantId, asPrincipalId } from '@fp/kernel';
import { makeError, ok, err } from '@fp/kernel';
import type { Result, Clock, IdGenerator, TenantId, PrincipalId } from '@fp/kernel';
import type { Action } from './actions.js';
import { ROLE_PERMISSIONS } from './actions.js';

export const FORBIDDEN_IMPERSONATION_ACTIONS: readonly Action[] = ['billing.write','apikey.write','data.delete','admin.control.write','admin.tenant.write','member.write','config.write'];

export interface ImpersonationGrant {
  grantId: string;
  operator: PrincipalId;
  tenantId: TenantId;
  expiresAt: string;
  forbiddenActions: readonly Action[];
  /** Set once the grant has been ended; an ended grant authorises nothing. */
  endedAt?: string;
}

export async function beginImpersonation(
  operator: PrincipalId,
  target: TenantId,
  ttlSeconds: number,
  deps: {
    clock: Clock;
    ids: IdGenerator;
    store: { query: (sql: string, params: unknown[]) => Promise<unknown[]> };
    queryPrincipal?: (id: PrincipalId) => Promise<unknown | null>;
    queryMembership?: (principalId: PrincipalId, tenantId: TenantId) => Promise<{ role: string } | null>;
    queryTenant?: (id: TenantId) => Promise<unknown | null>;
  },
): Promise<Result<ImpersonationGrant>> {
  const opValidated = asPrincipalId(operator as string);
  if (opValidated.status === 'error') {
    return err(makeError({ class: 'validation', code: 'identity.invalid_principal_id', userMessage: 'Invalid operator identifier.', operatorDetail: opValidated.error.operatorDetail, retryable: false }));
  }
  const tenantValidated = asTenantId(target as string);
  if (tenantValidated.status === 'error') {
    return err(makeError({ class: 'validation', code: 'identity.invalid_tenant_id', userMessage: 'Invalid tenant identifier.', operatorDetail: tenantValidated.error.operatorDetail, retryable: false }));
  }
  if (!Number.isInteger(ttlSeconds) || ttlSeconds < 60 || ttlSeconds > 3600) {
    return err(makeError({ class: 'validation', code: 'identity.invalid_ttl', userMessage: 'Impersonation TTL must be between 60 and 3600 seconds.', operatorDetail: 'beginImpersonation: ttlSeconds ' + String(ttlSeconds) + ' not in [60,3600]', retryable: false }));
  }
  let operatorRow: Record<string, unknown> | null = null;
  if (deps.queryPrincipal) {
    try {
      const r = await deps.queryPrincipal(operator);
      operatorRow = r as Record<string, unknown> | null;
    } catch (e) {
      return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'beginImpersonation: queryPrincipal threw ' + String(e), retryable: true }));
    }
  } else {
    try {
      const rows = await deps.store.query('SELECT * FROM identity.principals WHERE principal_id = $1', [operator]);
      operatorRow = rows && rows.length > 0 ? (rows[0] as Record<string, unknown>) : null;
    } catch (e) {
      return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'beginImpersonation: queryPrincipal via store threw ' + String(e), retryable: true }));
    }
  }
  if (!operatorRow) {
    return err(makeError({ class: 'authorization', code: 'identity.not_authorized_to_impersonate', userMessage: 'Not authorized to impersonate.', operatorDetail: 'beginImpersonation: operator not found ' + String(operator), retryable: false }));
  }
  const kind = (operatorRow.kind ?? operatorRow.principalKind) as string;
  if (kind !== 'user') {
    return err(makeError({ class: 'authorization', code: 'identity.not_authorized_to_impersonate', userMessage: 'Not authorized to impersonate.', operatorDetail: 'beginImpersonation: operator kind ' + String(kind) + ' not user', retryable: false }));
  }
  let hasImpersonate = false;
  try {
    if (deps.queryMembership) {
      // check internal tenant memberships: we need to search internal tenants or brute force check all memberships via store
      // For test flexibility, query store for internal tenants then check membership
      const internalRows = await deps.store.query("SELECT tenant_id FROM identity.tenants WHERE kind='internal'", []);
      for (const ir of internalRows as Record<string, unknown>[]) {
        const tid = (ir.tenant_id ?? ir.tenantId) as string;
        const mem = await deps.queryMembership(operator, tid as TenantId);
        if (mem) {
          const role = mem.role as string;
          const perms = (ROLE_PERMISSIONS as Record<string, readonly string[]>)[role] ?? [];
          if ((perms as readonly string[]).includes('admin.impersonate')) { hasImpersonate = true; break; }
        }
      }
    } else {
      const rows = await deps.store.query('SELECT role FROM identity.memberships WHERE principal_id = $1 AND tenant_id IN (SELECT tenant_id FROM identity.tenants WHERE kind = \'internal\')', [operator]);
      for (const r of rows as Record<string, unknown>[]) {
        const role = (r.role as string);
        const perms = (ROLE_PERMISSIONS as Record<string, readonly string[]>)[role] ?? [];
        if ((perms as readonly string[]).includes('admin.impersonate')) { hasImpersonate = true; break; }
      }
    }
  } catch (e) {
    return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'beginImpersonation: membership check threw ' + String(e), retryable: true }));
  }
  if (!hasImpersonate) {
    return err(makeError({ class: 'authorization', code: 'identity.not_authorized_to_impersonate', userMessage: 'Not authorized to impersonate.', operatorDetail: 'beginImpersonation: operator lacks admin.impersonate', retryable: false }));
  }
  let tenantExists = false;
  if (deps.queryTenant) {
    try { const t = await deps.queryTenant(target); if (t) tenantExists = true; } catch (e) { return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'beginImpersonation: queryTenant threw ' + String(e), retryable: true })); }
  } else {
    try { const rows = await deps.store.query('SELECT * FROM identity.tenants WHERE tenant_id = $1', [target]); if (rows && rows.length > 0) tenantExists = true; } catch (e) { return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'beginImpersonation: queryTenant via store threw ' + String(e), retryable: true })); }
  }
  if (!tenantExists) {
    return err(makeError({ class: 'not_found', code: 'identity.tenant_not_found', userMessage: 'Tenant not found.', operatorDetail: 'beginImpersonation: tenant not found ' + String(target), retryable: false }));
  }
  const grantId = deps.ids.next('grant');
  const expiresAt = new Date(deps.clock.now().getTime() + ttlSeconds * 1000).toISOString();
  try {
    await deps.store.query('INSERT INTO identity.impersonation_grants (grant_id, operator_id, tenant_id, expires_at, forbidden_actions) VALUES ($1,$2,$3,$4,$5)', [grantId, operator, target, expiresAt, [...FORBIDDEN_IMPERSONATION_ACTIONS]]);
  } catch (e) {
    return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'beginImpersonation: insert grant failed ' + String(e), retryable: true }));
  }
  const grant: ImpersonationGrant = { grantId, operator, tenantId: target, expiresAt, forbiddenActions: FORBIDDEN_IMPERSONATION_ACTIONS };
  return ok(grant);
}

export async function endImpersonation(
  grantId: string,
  deps: { clock: Clock; store: { query: (sql: string, params: unknown[]) => Promise<unknown[]> } },
): Promise<Result<void>> {
  if (typeof grantId !== 'string' || grantId.length < 1 || grantId.length > 128) {
    return err(makeError({ class: 'validation', code: 'identity.invalid_grant_id', userMessage: 'Invalid grant identifier.', operatorDetail: 'endImpersonation: grantId length invalid', retryable: false }));
  }
  try {
    const result: unknown = await deps.store.query('UPDATE identity.impersonation_grants SET ended_at = $2 WHERE grant_id = $1 AND ended_at IS NULL RETURNING grant_id', [grantId, deps.clock.now().toISOString()]);
    const rowCount = extractRowCount(result);
    if (rowCount > 0) return ok(undefined);
    const existsRows = await deps.store.query('SELECT 1 FROM identity.impersonation_grants WHERE grant_id = $1', [grantId]);
    if (existsRows && existsRows.length > 0) return ok(undefined);
    return err(makeError({ class: 'not_found', code: 'identity.grant_not_found', userMessage: 'Grant not found.', operatorDetail: 'endImpersonation: grant ' + grantId + ' not found', retryable: false }));
  } catch (e) {
    return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'endImpersonation: query failed ' + String(e), retryable: true }));
  }
}

function extractRowCount(result: unknown): number {
  if (result == null) return 0;
  if (Array.isArray(result) && (result as unknown[]).length === 0) return 0;
  const r = result as Record<string, unknown>;
  if (typeof r.rowCount === 'number') return r.rowCount;
  if (typeof r.affectedRows === 'number') return r.affectedRows;
  if (typeof r.count === 'number') return r.count;
  if (Array.isArray(result) && (result as unknown[]).length > 0) {
    // if array contains rows for UPDATE RETURNING, count them
    return (result as unknown[]).length;
  }
  return 0;
}
