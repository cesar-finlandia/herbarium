// @fp/identity apikeys — WU-09 Alg-09
import { asTenantId } from '@fp/kernel';
import { makeError, ok, err } from '@fp/kernel';
import type { Result, Clock, IdGenerator, TenantId } from '@fp/kernel';
import { actionSchema } from './actions.js';
import { createHash, randomBytes } from 'node:crypto';

export interface ApiKeyRecord {
  prefix: string;
  tenantId: TenantId;
  hashedSecret: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt?: string;
  revokedAt?: string;
}

export async function issueApiKey(
  tenantId: TenantId,
  scopes: string[],
  deps: {
    clock: Clock;
    ids: IdGenerator;
    store: { query: (sql: string, params: unknown[]) => Promise<unknown[]> };
    queryTenant?: (id: TenantId) => Promise<unknown | null>;
    /**
     * The principal that asked for the key. "Who issued this?" is the first question asked
     * of a key that turns up in a log, so the creator is recorded rather than a synthetic
     * service principal — which is only the fallback for a caller that has no actor
     * (DP-IDENTITY Alg-09 step 8).
     */
    createdBy?: string;
    /** Scopes the product defines for its own keys; a scope in this list is valid besides the identity actions. */
    allowedScopes?: readonly string[];
  },
): Promise<Result<{ key: string; prefix: string }>> {
  const validated = asTenantId(tenantId as string);
  if (validated.status === 'error') {
    return err(makeError({ class: 'validation', code: 'identity.invalid_tenant_id', userMessage: 'Invalid tenant identifier.', operatorDetail: validated.error.operatorDetail, retryable: false }));
  }
  let tenantExists = false;
  if (deps.queryTenant) {
    try {
      const t = await deps.queryTenant(tenantId);
      if (t) tenantExists = true;
    } catch (e) {
      return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'issueApiKey: queryTenant threw ' + String(e), retryable: true }));
    }
  } else {
    try {
      const rows = await deps.store.query('SELECT * FROM identity.tenants WHERE tenant_id = $1', [tenantId]);
      if (rows && rows.length > 0) tenantExists = true;
    } catch (e) {
      return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'issueApiKey: queryTenant threw ' + String(e), retryable: true }));
    }
  }
  if (!tenantExists) {
    return err(makeError({ class: 'not_found', code: 'identity.tenant_not_found', userMessage: 'Tenant not found.', operatorDetail: 'issueApiKey: tenant not found ' + String(tenantId), retryable: false }));
  }
  if (!Array.isArray(scopes) || scopes.length === 0) {
    return err(makeError({ class: 'validation', code: 'identity.invalid_scope', userMessage: 'Invalid scope.', operatorDetail: 'issueApiKey: scopes empty', retryable: false }));
  }
  const invalids: string[] = [];
  for (const s of scopes) {
    const parsed = actionSchema.safeParse(s);
    if (!parsed.success && !(deps.allowedScopes ?? []).includes(String(s))) invalids.push(String(s));
  }
  if (invalids.length > 0) {
    return err(makeError({ class: 'validation', code: 'identity.invalid_scope', userMessage: 'Invalid scope.', operatorDetail: 'issueApiKey: invalid scopes ' + invalids.join(','), retryable: false }));
  }
  let prefix = randomBytes(4).toString('hex');
  let secret = randomBytes(24).toString('base64url').replace(/[^A-Za-z0-9]/g, '').slice(0, 32).padEnd(32, '0');
  let hashedSecret = createHash('sha256').update(secret, 'utf8').digest('hex');
  try {
    const check = await deps.store.query('SELECT 1 FROM identity.api_keys WHERE prefix = $1', [prefix]);
    if (check && check.length > 0) {
      prefix = randomBytes(4).toString('hex');
      secret = randomBytes(24).toString('base64url').replace(/[^A-Za-z0-9]/g, '').slice(0, 32).padEnd(32, '0');
      hashedSecret = createHash('sha256').update(secret, 'utf8').digest('hex');
      const check2 = await deps.store.query('SELECT 1 FROM identity.api_keys WHERE prefix = $1', [prefix]);
      if (check2 && check2.length > 0) {
        return err(makeError({ class: 'internal', code: 'identity.prefix_collision', userMessage: 'Failed to generate API key.', operatorDetail: 'issueApiKey: prefix collision twice ' + prefix, retryable: false }));
      }
    }
  } catch (e) {
    return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'issueApiKey: prefix collision check failed ' + String(e), retryable: true }));
  }
  try {
    await deps.store.query('INSERT INTO identity.api_keys (prefix, tenant_id, hashed_secret, scopes, created_by) VALUES ($1,$2,$3,$4,$5)', [prefix, tenantId, hashedSecret, scopes, deps.createdBy ?? 'svc_identity']);
  } catch (e) {
    return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'issueApiKey: insert failed ' + String(e), retryable: true }));
  }
  const key = 'fp_' + prefix + '_' + secret;
  return ok({ key, prefix });
}

export async function revokeApiKey(
  prefix: string,
  deps: { clock: Clock; store: { query: (sql: string, params: unknown[]) => Promise<unknown[]> } },
): Promise<Result<void>> {
  if (typeof prefix !== 'string' || !/^[a-z0-9]{8}$/.test(prefix)) {
    return err(makeError({ class: 'validation', code: 'identity.invalid_prefix', userMessage: 'Invalid API key prefix.', operatorDetail: 'revokeApiKey: prefix ' + String(prefix) + ' failed regex /^[a-z0-9]{8}$/', retryable: false }));
  }
  try {
    const result: unknown = await deps.store.query('UPDATE identity.api_keys SET revoked_at = $2 WHERE prefix = $1 AND revoked_at IS NULL RETURNING prefix', [prefix, deps.clock.now().toISOString()]);
    const rowCount = extractRowCount(result);
    if (rowCount > 0) return ok(undefined);
    const existsRows = await deps.store.query('SELECT 1 FROM identity.api_keys WHERE prefix = $1', [prefix]);
    if (existsRows && existsRows.length > 0) return ok(undefined);
    return err(makeError({ class: 'not_found', code: 'identity.api_key_not_found', userMessage: 'API key not found.', operatorDetail: 'revokeApiKey: prefix ' + prefix + ' not found', retryable: false }));
  } catch (e) {
    return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'revokeApiKey: query failed ' + String(e), retryable: true }));
  }
}

function extractRowCount(result: unknown): number {
  if (result == null) return 0;
  if (Array.isArray(result)) return (result as unknown[]).length;
  const r = result as Record<string, unknown>;
  if (typeof r.rowCount === 'number') return r.rowCount;
  if (typeof r.affectedRows === 'number') return r.affectedRows;
  if (typeof r.count === 'number') return r.count;
  return 0;
}

export async function listApiKeys(
  tenantId: TenantId,
  deps: { store: { query: (sql: string, params: unknown[]) => Promise<unknown[]> } },
): Promise<Result<ApiKeyRecord[]>> {
  try {
    const rows = await deps.store.query('SELECT prefix, tenant_id, hashed_secret, scopes, created_at, last_used_at, revoked_at FROM identity.api_keys WHERE tenant_id=$1 ORDER BY created_at DESC', [tenantId]);
    const records: ApiKeyRecord[] = (rows as Record<string, unknown>[]).map((row) => {
      const createdAtRaw = row.created_at ?? row.createdAt;
      let createdAtIso: string;
      if (createdAtRaw instanceof Date) createdAtIso = (createdAtRaw as Date).toISOString();
      else if (typeof createdAtRaw === 'string') { const d = new Date(createdAtRaw as string); createdAtIso = isNaN(d.getTime()) ? String(createdAtRaw) : d.toISOString(); } else createdAtIso = new Date().toISOString();
      const lastUsedRaw = row.last_used_at ?? row.lastUsedAt;
      let lastUsedIso: string | undefined;
      if (lastUsedRaw instanceof Date) lastUsedIso = (lastUsedRaw as Date).toISOString();
      else if (typeof lastUsedRaw === 'string') { const d = new Date(lastUsedRaw as string); lastUsedIso = isNaN(d.getTime()) ? String(lastUsedRaw) : d.toISOString(); } else lastUsedIso = undefined;
      const revokedRaw = row.revoked_at ?? row.revokedAt;
      let revokedIso: string | undefined;
      if (revokedRaw instanceof Date) revokedIso = (revokedRaw as Date).toISOString();
      else if (typeof revokedRaw === 'string') { const d = new Date(revokedRaw as string); revokedIso = isNaN(d.getTime()) ? String(revokedRaw) : d.toISOString(); } else revokedIso = undefined;
      const rec: ApiKeyRecord = {
        prefix: row.prefix as string,
        tenantId: (row.tenant_id ?? row.tenantId) as TenantId,
        hashedSecret: (row.hashed_secret ?? row.hashedSecret) as string,
        scopes: (row.scopes as string[]) ?? [],
        createdAt: createdAtIso,
      };
      if (lastUsedIso) rec.lastUsedAt = lastUsedIso;
      if (revokedIso) rec.revokedAt = revokedIso;
      return rec;
    });
    return ok(records);
  } catch (e) {
    return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'listApiKeys: query failed ' + String(e), retryable: true }));
  }
}

export async function rotateApiKey(
  oldPrefix: string,
  tenantId: TenantId,
  scopes: string[],
  deps: { clock: Clock; ids: IdGenerator; store: { query: (sql: string, params: unknown[]) => Promise<unknown[]> }; queryTenant?: (id: TenantId) => Promise<unknown | null>; createdBy?: string },
): Promise<Result<{ key: string; prefix: string }>> {
  const revoked = await revokeApiKey(oldPrefix, { clock: deps.clock, store: deps.store });
  if (revoked.status === 'error') return revoked as unknown as Result<{ key: string; prefix: string }>;
  return issueApiKey(tenantId, scopes, deps);
}
