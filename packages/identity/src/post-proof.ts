// @fp/identity post-proof - principals resolved after a proof, email change, anonymisation (LOGIN-COMPAT-06..08)
import type { Result, Clock, IdGenerator, PrincipalId, TenantId } from '@fp/kernel';
import { makeError, ok, err } from '@fp/kernel';
import type { Principal, Tenant } from './model.js';
import { principalSchema, tenantSchema } from './model.js';
import type { IdentityStore } from './store.js';

export interface ResolvePrincipalInput {
  /** Already normalised by the caller (lower-case, ASCII domain). */
  email: string;
  displayName?: string;
  authMethod: 'passwordless' | 'social';
}

export interface ResolvedPrincipal {
  principal: Principal;
  created: boolean;
}

const EMAIL_REGEX = /^[^@]+@[^@]+\.[^@]+$/;

type Store = { query: (sql: string, params: unknown[]) => Promise<unknown[]> };

function invalidEmail(detail: string) {
  return err(
    makeError({
      class: 'validation',
      code: 'identity.invalid_email',
      userMessage: 'Invalid email address.',
      operatorDetail: detail,
      retryable: false,
    }),
  );
}

function dbUnavailable(detail: string) {
  return err(
    makeError({
      class: 'internal',
      code: 'identity.db_unavailable',
      userMessage: 'Service temporarily unavailable.',
      operatorDetail: detail,
      retryable: true,
    }),
  );
}

function mapPrincipalRow(row: Record<string, unknown>): Result<Principal> {
  const mapped: Principal = {
    principalId: String(row.principal_id) as PrincipalId,
    kind: String(row.kind) as Principal['kind'],
    displayName: String(row.display_name),
    authMethod: String(row.auth_method) as Principal['authMethod'],
    status: String(row.status) as Principal['status'],
    ...(row.email === null || row.email === undefined ? {} : { email: String(row.email) }),
  };
  const parsed = principalSchema.safeParse(mapped);
  if (!parsed.success) {
    return err(
      makeError({
        class: 'internal',
        code: 'identity.principal_schema_violation',
        userMessage: 'Internal principal data invalid.',
        operatorDetail: parsed.error.issues.map((i) => i.path.join('.') + ': ' + i.message).join('; '),
        retryable: false,
      }),
    );
  }
  return ok(parsed.data);
}

export async function resolveOrCreatePrincipal(
  input: ResolvePrincipalInput,
  deps: { clock: Clock; ids: IdGenerator; store: IdentityStore },
): Promise<Result<ResolvedPrincipal>> {
  if (typeof input.email !== 'string' || input.email.length < 3 || input.email.length > 254 || !EMAIL_REGEX.test(input.email)) {
    return invalidEmail('resolveOrCreatePrincipal: invalid email ' + String(input.email)) as Result<ResolvedPrincipal>;
  }
  let rows: unknown[];
  try {
    rows = await deps.store.query("SELECT * FROM identity.principals WHERE email = $1 AND kind = 'user'", [input.email]);
  } catch (e) {
    return dbUnavailable('resolveOrCreatePrincipal: lookup failed ' + String(e)) as Result<ResolvedPrincipal>;
  }
  if (rows.length > 0) {
    const mapped = mapPrincipalRow(rows[0] as Record<string, unknown>);
    if (mapped.status !== 'ok') return mapped as unknown as Result<ResolvedPrincipal>;
    if (mapped.value.status === 'suspended') {
      return err(
        makeError({
          class: 'authorization',
          code: 'identity.principal_suspended',
          userMessage: 'Account suspended. Contact support.',
          operatorDetail: 'resolveOrCreatePrincipal: principal ' + mapped.value.principalId + ' suspended',
          retryable: false,
        }),
      ) as Result<ResolvedPrincipal>;
    }
    return ok({ principal: mapped.value, created: false });
  }
  const principalId = deps.ids.next('usr').toLowerCase();
  const rawDisplay = (input.displayName ?? input.email.split('@')[0] ?? '').trim().slice(0, 64);
  const displayName = rawDisplay.length === 0 ? 'User' : rawDisplay;
  try {
    await deps.store.query(
      "INSERT INTO identity.principals (principal_id, kind, display_name, email, auth_method, status, external_id) VALUES ($1,'user',$2,$3,$4,'active',$1)",
      [principalId, displayName, input.email, input.authMethod],
    );
  } catch (e) {
    return dbUnavailable('resolveOrCreatePrincipal: insert failed ' + String(e)) as Result<ResolvedPrincipal>;
  }
  const principal: Principal = {
    principalId: principalId as PrincipalId,
    kind: 'user',
    displayName,
    email: input.email,
    authMethod: input.authMethod,
    status: 'active',
  };
  const parsed = principalSchema.safeParse(principal);
  if (!parsed.success) {
    return err(
      makeError({
        class: 'internal',
        code: 'identity.principal_schema_violation',
        userMessage: 'Internal principal data invalid.',
        operatorDetail: parsed.error.issues.map((i) => i.path.join('.') + ': ' + i.message).join('; '),
        retryable: false,
      }),
    ) as Result<ResolvedPrincipal>;
  }
  void deps.clock;
  return ok({ principal: parsed.data, created: true });
}

export async function getPrincipal(principalId: PrincipalId, deps: { store: Store }): Promise<Result<Principal>> {
  let rows: unknown[];
  try {
    rows = await deps.store.query('SELECT * FROM identity.principals WHERE principal_id = $1', [principalId]);
  } catch (e) {
    return dbUnavailable('getPrincipal: query failed ' + String(e)) as Result<Principal>;
  }
  if (rows.length === 0) {
    return err(
      makeError({
        class: 'not_found',
        code: 'identity.principal_not_found',
        userMessage: 'Account not found.',
        operatorDetail: 'getPrincipal: no row for ' + String(principalId),
        retryable: false,
      }),
    ) as Result<Principal>;
  }
  return mapPrincipalRow(rows[0] as Record<string, unknown>);
}

export async function findPrincipalByEmail(email: string, deps: { store: Store }): Promise<Result<Principal | null>> {
  let rows: unknown[];
  try {
    rows = await deps.store.query("SELECT * FROM identity.principals WHERE email = $1 AND kind = 'user'", [email]);
  } catch (e) {
    return dbUnavailable('findPrincipalByEmail: query failed ' + String(e)) as Result<Principal | null>;
  }
  if (rows.length === 0) return ok(null);
  const mapped = mapPrincipalRow(rows[0] as Record<string, unknown>);
  if (mapped.status !== 'ok') return mapped as unknown as Result<Principal | null>;
  return ok(mapped.value);
}

export async function changePrincipalEmail(principalId: PrincipalId, newEmail: string, deps: { store: IdentityStore }): Promise<Result<void>> {
  if (typeof newEmail !== 'string' || newEmail.length < 3 || newEmail.length > 254 || !EMAIL_REGEX.test(newEmail)) {
    return invalidEmail('changePrincipalEmail: invalid email ' + String(newEmail)) as unknown as Result<void>;
  }
  let rows: unknown[];
  try {
    rows = await deps.store.query("SELECT principal_id FROM identity.principals WHERE email = $1 AND kind = 'user'", [newEmail]);
  } catch (e) {
    return dbUnavailable('changePrincipalEmail: lookup failed ' + String(e)) as unknown as Result<void>;
  }
  if (rows.length > 0 && String((rows[0] as Record<string, unknown>).principal_id) !== String(principalId)) {
    return err(
      makeError({
        class: 'conflict',
        code: 'identity.email_in_use',
        userMessage: 'That email address is already in use.',
        operatorDetail: 'changePrincipalEmail: ' + newEmail + ' belongs to another principal',
        retryable: false,
      }),
    );
  }
  try {
    await deps.store.query('UPDATE identity.principals SET email = $2 WHERE principal_id = $1', [principalId, newEmail]);
    await deps.store.query('UPDATE identity.principals SET session_epoch = session_epoch + 1 WHERE principal_id = $1', [principalId]);
  } catch (e) {
    return dbUnavailable('changePrincipalEmail: update failed ' + String(e)) as unknown as Result<void>;
  }
  return ok(undefined);
}

export async function anonymizePrincipal(principalId: PrincipalId, deps: { store: IdentityStore }): Promise<Result<void>> {
  try {
    await deps.store.query('DELETE FROM identity.memberships WHERE principal_id = $1', [principalId]);
    const rows = await deps.store.query(
      "UPDATE identity.principals SET email = NULL, display_name = 'Deleted account', status = 'suspended', session_epoch = session_epoch + 1 WHERE principal_id = $1 RETURNING principal_id",
      [principalId],
    );
    if (rows.length === 0) {
      return err(
        makeError({
          class: 'not_found',
          code: 'identity.principal_not_found',
          userMessage: 'Account not found.',
          operatorDetail: 'anonymizePrincipal: no row for ' + String(principalId),
          retryable: false,
        }),
      );
    }
  } catch (e) {
    return dbUnavailable('anonymizePrincipal: failed ' + String(e)) as unknown as Result<void>;
  }
  return ok(undefined);
}

export async function listSoleOwnerTenants(principalId: PrincipalId, deps: { store: IdentityStore }): Promise<Result<TenantId[]>> {
  let rows: unknown[];
  try {
    rows = await deps.store.query('SELECT * FROM identity.memberships WHERE principal_id = $1', [principalId]);
  } catch (e) {
    return dbUnavailable('listSoleOwnerTenants: lookup failed ' + String(e)) as unknown as Result<TenantId[]>;
  }
  const owned = (rows as Record<string, unknown>[])
    .filter((r) => String(r.role) === 'owner')
    .map((r) => String(r.tenant_id) as TenantId);
  const sole: TenantId[] = [];
  for (const tenantId of owned) {
    let countRows: unknown[];
    try {
      countRows = await deps.store.query("SELECT COUNT(*) FROM identity.memberships WHERE tenant_id = $1 AND role = 'owner'", [tenantId]);
    } catch (e) {
      return dbUnavailable('listSoleOwnerTenants: count failed ' + String(e)) as unknown as Result<TenantId[]>;
    }
    const raw = (countRows[0] as Record<string, unknown> | undefined)?.count;
    const count = typeof raw === 'number' ? raw : Number(raw);
    if (count === 1) sole.push(tenantId);
  }
  return ok(sole);
}

export async function ensureInternalTenant(
  input: { tenantId: string; name: string },
  deps: { clock: Clock; store: IdentityStore },
): Promise<Result<Tenant>> {
  if (typeof input.tenantId !== 'string' || !/^[a-z0-9][a-z0-9_-]{2,63}$/.test(input.tenantId)) {
    return err(
      makeError({
        class: 'validation',
        code: 'identity.invalid_tenant_id',
        userMessage: 'Invalid tenant identifier.',
        operatorDetail: 'ensureInternalTenant: invalid tenantId ' + String(input.tenantId),
        retryable: false,
      }),
    );
  }
  const trimmedName = typeof input.name === 'string' ? input.name.trim() : '';
  if (trimmedName.length < 1 || trimmedName.length > 128) {
    return err(
      makeError({
        class: 'validation',
        code: 'identity.invalid_tenant_name',
        userMessage: 'Invalid tenant name.',
        operatorDetail: 'ensureInternalTenant: name length out of bounds 1..128',
        retryable: false,
      }),
    );
  }
  const mapTenant = (row: Record<string, unknown>): Result<Tenant> => {
    const createdAtRaw = row.created_at;
    const createdAtIso = createdAtRaw instanceof Date ? createdAtRaw.toISOString() : String(createdAtRaw ?? deps.clock.now().toISOString());
    const parsed = tenantSchema.safeParse({
      tenantId: String(row.tenant_id),
      kind: String(row.kind),
      name: String(row.name),
      status: String(row.status ?? 'active'),
      createdAt: createdAtIso,
      deletionState: String(row.deletion_state ?? 'none'),
      residency: String(row.residency ?? 'unspecified'),
    });
    if (!parsed.success) {
      return err(
        makeError({
          class: 'internal',
          code: 'identity.tenant_schema_violation',
          userMessage: 'Internal tenant data invalid.',
          operatorDetail: parsed.error.issues.map((i) => i.path.join('.') + ': ' + i.message).join('; '),
          retryable: false,
        }),
      );
    }
    return ok(parsed.data);
  };
  let rows: unknown[];
  try {
    rows = await deps.store.query('SELECT * FROM identity.tenants WHERE tenant_id = $1', [input.tenantId]);
  } catch (e) {
    return dbUnavailable('ensureInternalTenant: lookup failed ' + String(e)) as unknown as Result<Tenant>;
  }
  if (rows.length > 0) {
    const row = rows[0] as Record<string, unknown>;
    if (String(row.kind) !== 'internal') {
      return err(
        makeError({
          class: 'conflict',
          code: 'identity.internal_tenant_conflict',
          userMessage: 'Tenant already exists.',
          operatorDetail: 'ensureInternalTenant: ' + input.tenantId + ' exists with kind ' + String(row.kind),
          retryable: false,
        }),
      );
    }
    return mapTenant(row);
  }
  const now = deps.clock.now().toISOString();
  try {
    await deps.store.query(
      "INSERT INTO identity.tenants (tenant_id, kind, name, status, deletion_state, residency, created_at) VALUES ($1,'internal',$2,'active','none','unspecified',$3)",
      [input.tenantId, trimmedName, now],
    );
  } catch (e) {
    const reread = await deps.store.query('SELECT * FROM identity.tenants WHERE tenant_id = $1', [input.tenantId]);
    if (reread.length > 0) return mapTenant(reread[0] as Record<string, unknown>);
    return dbUnavailable('ensureInternalTenant: insert failed ' + String(e)) as unknown as Result<Tenant>;
  }
  const created: Tenant = {
    tenantId: input.tenantId as Tenant['tenantId'],
    kind: 'internal',
    name: trimmedName,
    status: 'active',
    createdAt: now,
    deletionState: 'none',
    residency: 'unspecified',
  };
  return ok(created);
}

export async function ensureInternalMember(
  tenantId: TenantId,
  principalId: PrincipalId,
  deps: { clock: Clock; store: IdentityStore },
): Promise<Result<void>> {
  let rows: unknown[];
  try {
    rows = await deps.store.query('SELECT * FROM identity.tenants WHERE tenant_id = $1', [tenantId]);
  } catch (e) {
    return dbUnavailable('ensureInternalMember: lookup failed ' + String(e)) as unknown as Result<void>;
  }
  if (rows.length === 0 || String((rows[0] as Record<string, unknown>).kind) !== 'internal') {
    return err(
      makeError({
        class: 'not_found',
        code: 'identity.tenant_not_found',
        userMessage: 'Tenant not found.',
        operatorDetail: 'ensureInternalMember: no internal tenant ' + String(tenantId),
        retryable: false,
      }),
    );
  }
  try {
    await deps.store.query(
      "INSERT INTO identity.memberships (principal_id, tenant_id, role, granted_by, granted_at) VALUES ($1,$2,'owner',$1,$3) ON CONFLICT DO NOTHING",
      [principalId, tenantId, deps.clock.now().toISOString()],
    );
  } catch (e) {
    return dbUnavailable('ensureInternalMember: insert failed ' + String(e)) as unknown as Result<void>;
  }
  return ok(undefined);
}


