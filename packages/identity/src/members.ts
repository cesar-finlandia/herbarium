// @fp/identity members — invitations and role assignment (Alg-12 / WU-12)
import { z } from 'zod';
import { asTenantId, asPrincipalId } from '@fp/kernel';
import { makeError, ok, err } from '@fp/kernel';
import type { Result, Clock, TenantId, PrincipalId } from '@fp/kernel';
import type { IdentityProviderAdapter } from './provider.js';
import type { Role, Membership } from './model.js';
import { membershipSchema } from './model.js';
import type { AuthorizationQuery, AuthorizationDecision } from './authorize.js';

const EMAIL_REGEX = /^[^@]+@[^@]+\.[^@]+$/;
const roleSchema = z.enum(['owner', 'admin', 'member', 'viewer']);

export const ROLE_RANK: Readonly<Record<Role, number>> = { viewer: 0, member: 1, admin: 2, owner: 3 };

async function refusalIfAboveActor(
  store: Store,
  actor: PrincipalId,
  tenantId: TenantId,
  requestedRole: Role,
): Promise<ReturnType<typeof err> | null> {
  let rows: unknown[];
  try {
    rows = await store.query('SELECT role FROM identity.memberships WHERE principal_id = $1 AND tenant_id = $2', [actor, tenantId]);
  } catch (e) {
    return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'role ceiling: membership lookup threw ' + String(e), retryable: true }));
  }
  if (rows.length === 0) return null;
  const actorRole = (rows[0] as Record<string, unknown>).role as Role;
  if (ROLE_RANK[requestedRole] > ROLE_RANK[actorRole]) {
    return err(
      makeError({
        class: 'authorization',
        code: 'identity.role_above_actor',
        userMessage: 'You cannot grant a role above your own.',
        operatorDetail: 'role ceiling: actor role ' + String(actorRole) + ' cannot grant ' + String(requestedRole),
        retryable: false,
      }),
    );
  }
  return null;
}

type Store = { query: (sql: string, params: unknown[]) => Promise<unknown[]> };

export async function invite(
  tenantId: TenantId,
  email: string,
  role: Role,
  actor: PrincipalId,
  deps: {
    clock: Clock;
    provider: IdentityProviderAdapter;
    queryTenant?: (id: TenantId) => Promise<unknown | null>;
    queryMembership?: (principalId: PrincipalId, tenantId: TenantId) => Promise<unknown | null>;
    store: Store;
    authorize: (q: AuthorizationQuery) => Promise<Result<AuthorizationDecision>>;
  },
): Promise<Result<void>> {
  const tIdRes = asTenantId(tenantId as string);
  if (tIdRes.status === 'error') {
    return err(
      makeError({
        class: 'validation',
        code: 'identity.invalid_tenant_id',
        userMessage: 'Invalid tenant identifier.',
        operatorDetail: tIdRes.error.operatorDetail,
        retryable: false,
      }),
    );
  }
  if (typeof email !== 'string' || email.length < 3 || email.length > 254 || !EMAIL_REGEX.test(email)) {
    return err(
      makeError({
        class: 'validation',
        code: 'identity.invalid_email',
        userMessage: 'Invalid email address.',
        operatorDetail: 'invite: invalid email ' + String(email),
        retryable: false,
      }),
    );
  }
  const roleParsed = roleSchema.safeParse(role);
  if (!roleParsed.success) {
    return err(
      makeError({
        class: 'validation',
        code: 'identity.invalid_role',
        userMessage: 'Invalid role.',
        operatorDetail: 'invite: invalid role ' + String(role),
        retryable: false,
      }),
    );
  }
  const actorRes = asPrincipalId(actor as string);
  if (actorRes.status === 'error') {
    return err(
      makeError({
        class: 'validation',
        code: 'identity.invalid_principal_id',
        userMessage: 'Invalid actor identifier.',
        operatorDetail: actorRes.error.operatorDetail,
        retryable: false,
      }),
    );
  }

  // authorize actor with member.write
  // Need to lookup actor principal row for authorize query – try via store
  let actorPrincipal: any = null;
  try {
    const rows = await deps.store.query('SELECT * FROM identity.principals WHERE principal_id = $1', [actor]);
    if (rows && (rows as unknown[]).length > 0) actorPrincipal = (rows as Record<string, unknown>[])[0];
  } catch {}
  // fallback minimal principal if not found – still attempt authorize with synthetic
  if (!actorPrincipal) {
    actorPrincipal = {
      principalId: actor,
      kind: 'user',
      displayName: String(actor),
      email: undefined,
      authMethod: 'passwordless',
      status: 'active',
    };
  } else {
    actorPrincipal = {
      principalId: (actorPrincipal.principal_id ?? actorPrincipal.principalId ?? actor) as string,
      kind: actorPrincipal.kind ?? 'user',
      displayName: actorPrincipal.display_name ?? actorPrincipal.displayName ?? String(actor),
      email: actorPrincipal.email ?? undefined,
      authMethod: actorPrincipal.auth_method ?? actorPrincipal.authMethod ?? 'passwordless',
      status: actorPrincipal.status ?? 'active',
    };
  }

  const authQuery: AuthorizationQuery = {
    principal: actorPrincipal,
    tenantId,
    action: 'member.write',
  };
  let authRes: Result<AuthorizationDecision>;
  try {
    authRes = await deps.authorize(authQuery);
  } catch (e) {
    return err(
      makeError({
        class: 'internal',
        code: 'identity.db_unavailable',
        userMessage: 'Service temporarily unavailable.',
        operatorDetail: 'invite: authorize threw ' + String(e),
        retryable: true,
      }),
    );
  }
  if (authRes.status === 'error') return authRes as unknown as Result<void>;
  if (authRes.status === 'degraded') {
    return err(
      makeError({
        class: 'internal',
        code: 'identity.authorize_degraded',
        userMessage: 'Authorization temporarily unavailable.',
        operatorDetail: 'invite: authorize degraded',
        retryable: true,
      }),
    );
  }
  if (!authRes.value.allowed) {
    return err(
      makeError({
        class: 'authorization',
        code: 'identity.not_authorized_to_invite',
        userMessage: 'Not authorized to invite members.',
        operatorDetail: 'invite: actor ' + String(actor) + ' not authorized to invite for tenant ' + String(tenantId) + ' reason ' + authRes.value.reasonCode,
        retryable: false,
      }),
    );
  }

  const inviteCeiling = await refusalIfAboveActor(deps.store, actor, tenantId, role);
  if (inviteCeiling !== null) return inviteCeiling as unknown as Result<void>;

  // check tenant not deleting
  let tenantRow: Record<string, unknown> | null = null;
  if (deps.queryTenant) {
    try {
      const t = (await deps.queryTenant(tenantId)) as Record<string, unknown> | null;
      tenantRow = t;
    } catch (e) {
      return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'invite: queryTenant threw ' + String(e), retryable: true }));
    }
  } else {
    try {
      const rows = await deps.store.query('SELECT * FROM identity.tenants WHERE tenant_id = $1', [tenantId]);
      tenantRow = rows && rows.length > 0 ? (rows[0] as Record<string, unknown>) : null;
    } catch (e) {
      return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'invite: tenant query threw ' + String(e), retryable: true }));
    }
  }
  if (!tenantRow) {
    return err(makeError({ class: 'not_found', code: 'identity.tenant_not_found', userMessage: 'Tenant not found.', operatorDetail: 'invite: tenant not found ' + String(tenantId), retryable: false }));
  }
  const status = (tenantRow.status ?? tenantRow.tenantStatus) as string;
  if (status === 'deleting') {
    return err(makeError({ class: 'conflict', code: 'identity.tenant_deleting', userMessage: 'Tenant is being deleted.', operatorDetail: 'invite: tenant ' + String(tenantId) + ' is deleting', retryable: false }));
  }

  // ensure principal: SELECT WHERE email and kind user else provider.createUser(email)
  let targetPrincipalId: string | null = null;
  try {
    const rows = await deps.store.query('SELECT principal_id FROM identity.principals WHERE email = $1 AND kind = \'user\'', [email]);
    // some stores use generic query with params; also try without kind filter fallback
    if (rows && rows.length > 0) {
      const r = rows[0] as Record<string, unknown>;
      targetPrincipalId = (r.principal_id as string) ?? (r.principalId as string) ?? null;
      if (!targetPrincipalId && typeof Object.values(r)[0] === 'string') targetPrincipalId = Object.values(r)[0] as string;
    } else {
      const rows2 = await deps.store.query('SELECT principal_id FROM identity.principals WHERE email = $1', [email]);
      if (rows2 && rows2.length > 0) {
        const r = rows2[0] as Record<string, unknown>;
        // ensure kind is user if filtered? check
        const kind = (r.kind as string) ?? 'user';
        if (kind === 'user' || !r.kind) {
          targetPrincipalId = (r.principal_id as string) ?? (r.principalId as string) ?? Object.values(r)[0] as string;
        }
      }
    }
  } catch (e) {
    // if query failed, proceed to provider creation attempt
  }
  if (!targetPrincipalId) {
    const created = await deps.provider.createUser(email);
    if (created.status === 'error') return created as unknown as Result<void>;
    if (created.status === 'degraded') {
      return err(makeError({ class: 'internal', code: 'identity.create_user_failed', userMessage: 'Failed to create user.', operatorDetail: 'invite: provider.createUser degraded', retryable: false }));
    }
    targetPrincipalId = created.value.externalId;
    // verify principal row exists – some providers store via store, others via in-memory; if not in store, try to insert via store for membership FK
    try {
      const check = await deps.store.query('SELECT principal_id FROM identity.principals WHERE principal_id = $1', [targetPrincipalId]);
      if (!check || check.length === 0) {
        // attempt insert minimal principal row so FK succeeds; ignore if fails (maybe provider already did via same store)
        try {
          await deps.store.query('INSERT INTO identity.principals (principal_id, kind, display_name, email, auth_method, status) VALUES ($1,\'user\',$2,$3,\'passwordless\',\'active\')', [targetPrincipalId, email.split('@')[0] ?? email, email]);
        } catch {}
      }
    } catch {}
    // re-select to confirm
    if (!targetPrincipalId) {
      return err(makeError({ class: 'internal', code: 'identity.create_user_failed', userMessage: 'Failed to create user.', operatorDetail: 'invite: no externalId after createUser', retryable: false }));
    }
  }

  // check existing membership
  let existing: unknown = null;
  if (deps.queryMembership) {
    try {
      existing = await deps.queryMembership(targetPrincipalId as PrincipalId, tenantId);
    } catch (e) {
      return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'invite: queryMembership threw ' + String(e), retryable: true }));
    }
  } else {
    try {
      const rows = await deps.store.query('SELECT role FROM identity.memberships WHERE principal_id = $1 AND tenant_id = $2', [targetPrincipalId, tenantId]);
      if (rows && rows.length > 0) existing = (rows as Record<string, unknown>[])[0];
    } catch (e) {
      return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'invite: membership check threw ' + String(e), retryable: true }));
    }
  }
  if (existing) {
    return err(makeError({ class: 'conflict', code: 'identity.already_member', userMessage: 'User is already a member of this tenant.', operatorDetail: 'invite: principal ' + String(targetPrincipalId) + ' already member of ' + String(tenantId), retryable: false }));
  }

  const nowIso = deps.clock.now().toISOString();
  try {
    await deps.store.query('INSERT INTO identity.memberships (principal_id, tenant_id, role, granted_by, granted_at) VALUES ($1,$2,$3,$4,$5)', [targetPrincipalId, tenantId, role, actor, nowIso]);
  } catch (e) {
    const msg = String(e);
    if (/duplicate|unique|already/i.test(msg)) {
      return err(makeError({ class: 'conflict', code: 'identity.already_member', userMessage: 'User is already a member of this tenant.', operatorDetail: 'invite: duplicate insert ' + msg, retryable: false }));
    }
    return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'invite: insert membership failed ' + msg, retryable: true }));
  }
  return ok(undefined);
}

export async function setRole(
  tenantId: TenantId,
  principalId: PrincipalId,
  role: Role,
  actor: PrincipalId,
  deps: {
    clock: Clock;
    provider?: IdentityProviderAdapter;
    queryTenant?: (id: TenantId) => Promise<unknown | null>;
    queryMembership?: (principalId: PrincipalId, tenantId: TenantId) => Promise<{ role: Role } | null>;
    store: Store;
    authorize: (q: AuthorizationQuery) => Promise<Result<AuthorizationDecision>>;
  },
): Promise<Result<void>> {
  const tIdRes = asTenantId(tenantId as string);
  if (tIdRes.status === 'error') {
    return err(makeError({ class: 'validation', code: 'identity.invalid_tenant_id', userMessage: 'Invalid tenant identifier.', operatorDetail: tIdRes.error.operatorDetail, retryable: false }));
  }
  const pIdRes = asPrincipalId(principalId as string);
  if (pIdRes.status === 'error') {
    return err(makeError({ class: 'validation', code: 'identity.invalid_principal_id', userMessage: 'Invalid principal identifier.', operatorDetail: pIdRes.error.operatorDetail, retryable: false }));
  }
  const roleParsed = roleSchema.safeParse(role);
  if (!roleParsed.success) {
    return err(makeError({ class: 'validation', code: 'identity.invalid_role', userMessage: 'Invalid role.', operatorDetail: 'setRole: invalid role ' + String(role), retryable: false }));
  }
  const actorRes = asPrincipalId(actor as string);
  if (actorRes.status === 'error') {
    return err(makeError({ class: 'validation', code: 'identity.invalid_principal_id', userMessage: 'Invalid actor identifier.', operatorDetail: actorRes.error.operatorDetail, retryable: false }));
  }

  // authorize actor with member.write
  let actorPrincipal: any = null;
  try {
    const rows = await deps.store.query('SELECT * FROM identity.principals WHERE principal_id = $1', [actor]);
    if (rows && rows.length > 0) actorPrincipal = (rows as Record<string, unknown>[])[0];
  } catch {}
  if (!actorPrincipal) {
    actorPrincipal = { principalId: actor, kind: 'user', displayName: String(actor), email: undefined, authMethod: 'passwordless', status: 'active' };
  } else {
    actorPrincipal = {
      principalId: (actorPrincipal.principal_id ?? actorPrincipal.principalId ?? actor) as string,
      kind: actorPrincipal.kind ?? 'user',
      displayName: actorPrincipal.display_name ?? actorPrincipal.displayName ?? String(actor),
      email: actorPrincipal.email ?? undefined,
      authMethod: actorPrincipal.auth_method ?? actorPrincipal.authMethod ?? 'passwordless',
      status: actorPrincipal.status ?? 'active',
    };
  }
  const authQuery: AuthorizationQuery = { principal: actorPrincipal, tenantId, action: 'member.write' };
  let authRes: Result<AuthorizationDecision>;
  try {
    authRes = await deps.authorize(authQuery);
  } catch (e) {
    return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'setRole: authorize threw ' + String(e), retryable: true }));
  }
  if (authRes.status === 'error') return authRes as unknown as Result<void>;
  if (authRes.status === 'degraded') return err(makeError({ class: 'internal', code: 'identity.authorize_degraded', userMessage: 'Authorization temporarily unavailable.', operatorDetail: 'setRole: authorize degraded', retryable: true }));
  if (!authRes.value.allowed) {
    return err(makeError({ class: 'authorization', code: 'identity.not_authorized_to_invite', userMessage: 'Not authorized to modify members.', operatorDetail: 'setRole: actor ' + String(actor) + ' not authorized reason ' + authRes.value.reasonCode, retryable: false }));
  }

  const setRoleCeiling = await refusalIfAboveActor(deps.store, actor, tenantId, role);
  if (setRoleCeiling !== null) return setRoleCeiling as unknown as Result<void>;

  // verify tenant exists
  let tenantRow: Record<string, unknown> | null = null;
  if (deps.queryTenant) {
    try { const t = (await deps.queryTenant(tenantId)) as Record<string, unknown> | null; tenantRow = t; } catch (e) { return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'setRole: queryTenant threw ' + String(e), retryable: true })); }
  } else {
    try { const rows = await deps.store.query('SELECT * FROM identity.tenants WHERE tenant_id = $1', [tenantId]); tenantRow = rows && rows.length > 0 ? (rows[0] as Record<string, unknown>) : null; } catch (e) { return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'setRole: tenant query threw ' + String(e), retryable: true })); }
  }
  if (!tenantRow) {
    return err(makeError({ class: 'not_found', code: 'identity.tenant_not_found', userMessage: 'Tenant not found.', operatorDetail: 'setRole: tenant not found ' + String(tenantId), retryable: false }));
  }
  // verify principal exists
  let principalExists = false;
  try {
    const rows = await deps.store.query('SELECT * FROM identity.principals WHERE principal_id = $1', [principalId]);
    if (rows && rows.length > 0) principalExists = true;
  } catch (e) {
    return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'setRole: principal query threw ' + String(e), retryable: true }));
  }
  if (!principalExists) {
    return err(makeError({ class: 'not_found', code: 'identity.principal_not_found', userMessage: 'Principal not found.', operatorDetail: 'setRole: principal not found ' + String(principalId), retryable: false }));
  }

  // fetch target membership
  let targetMembership: { role: Role } | null = null;
  if (deps.queryMembership) {
    try { targetMembership = (await deps.queryMembership(principalId, tenantId)) as { role: Role } | null; } catch (e) { return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'setRole: queryMembership threw ' + String(e), retryable: true })); }
  } else {
    try {
      const rows = await deps.store.query('SELECT role FROM identity.memberships WHERE principal_id = $1 AND tenant_id = $2', [principalId, tenantId]);
      if (rows && rows.length > 0) {
        const r = rows[0] as Record<string, unknown>;
        targetMembership = { role: r.role as Role };
      }
    } catch (e) {
      return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'setRole: membership lookup threw ' + String(e), retryable: true }));
    }
  }
  if (!targetMembership) {
    return err(makeError({ class: 'not_found', code: 'identity.membership_not_found', userMessage: 'Membership not found.', operatorDetail: 'setRole: membership not found principal ' + String(principalId) + ' tenant ' + String(tenantId), retryable: false }));
  }

  // last-owner guard
  if (targetMembership.role === 'owner' && role !== 'owner') {
    let count = 0;
    try {
      const rows = await deps.store.query('SELECT COUNT(*) FROM identity.memberships WHERE tenant_id = $1 AND role = \'owner\'', [tenantId]);
      if (rows && rows.length > 0) {
        const r = rows[0] as Record<string, unknown>;
        const rawCount = r.count ?? r['count(*)'] ?? Object.values(r)[0];
        count = typeof rawCount === 'number' ? rawCount : Number(rawCount);
        if (Number.isNaN(count)) count = 1; // fallback assume 1 to be safe
      } else {
        count = 1;
      }
    } catch (e) {
      return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'setRole: count owners threw ' + String(e), retryable: true }));
    }
    if (count === 1) {
      return err(makeError({ class: 'conflict', code: 'identity.last_owner', userMessage: 'Cannot remove the last owner.', operatorDetail: 'setRole: last owner guard tenant ' + String(tenantId), retryable: false }));
    }
  }

  const nowIso = deps.clock.now().toISOString();
  try {
    const updated = await deps.store.query('UPDATE identity.memberships SET role = $3, granted_by = $4, granted_at = $5 WHERE principal_id = $1 AND tenant_id = $2 RETURNING principal_id', [principalId, tenantId, role, actor, nowIso]);
    if (updated.length === 0) {
      return err(makeError({ class: 'not_found', code: 'identity.membership_not_found', userMessage: 'Membership not found.', operatorDetail: 'setRole: update matched no membership for ' + String(principalId) + ' in ' + String(tenantId), retryable: false }));
    }
  } catch (e) {
    return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'setRole: update failed ' + String(e), retryable: true }));
  }
  return ok(undefined);
}

export async function list(
  tenantId: TenantId,
  deps: { store: Store },
): Promise<Result<Membership[]>> {
  const tIdRes = asTenantId(tenantId as string);
  if (tIdRes.status === 'error') {
    return err(makeError({ class: 'validation', code: 'identity.invalid_tenant_id', userMessage: 'Invalid tenant identifier.', operatorDetail: tIdRes.error.operatorDetail, retryable: false }));
  }
  let rows: unknown[];
  try {
    rows = await deps.store.query('SELECT * FROM identity.memberships WHERE tenant_id = $1 ORDER BY granted_at ASC', [tenantId]);
  } catch (e) {
    return err(makeError({ class: 'internal', code: 'identity.db_unavailable', userMessage: 'Service temporarily unavailable.', operatorDetail: 'list: query threw ' + String(e), retryable: true }));
  }
  const mapped: Membership[] = [];
  for (const raw of rows as Record<string, unknown>[]) {
    const grantedAtRaw = raw.granted_at ?? raw.grantedAt ?? raw['granted_at'];
    let grantedAtIso: string;
    if (grantedAtRaw instanceof Date) grantedAtIso = (grantedAtRaw as Date).toISOString();
    else if (typeof grantedAtRaw === 'string') {
      const d = new Date(grantedAtRaw as string);
      grantedAtIso = isNaN(d.getTime()) ? String(grantedAtRaw) : d.toISOString();
    } else {
      grantedAtIso = new Date().toISOString();
    }
    const m: Membership = {
      principalId: (raw.principal_id ?? raw.principalId) as PrincipalId,
      tenantId: (raw.tenant_id ?? raw.tenantId) as TenantId,
      role: raw.role as Role,
      grantedBy: (raw.granted_by ?? raw.grantedBy) as PrincipalId,
      grantedAt: grantedAtIso,
    };
    const parsed = membershipSchema.safeParse(m);
    if (!parsed.success) {
      return err(
        makeError({
          class: 'internal',
          code: 'identity.membership_schema_violation',
          userMessage: 'Internal membership data invalid.',
          operatorDetail: parsed.error.issues.map((i) => i.path.join('.') + ': ' + i.message).join('; '),
          retryable: false,
        }),
      );
    }
    mapped.push(parsed.data as Membership);
  }
  return ok(mapped);
}
