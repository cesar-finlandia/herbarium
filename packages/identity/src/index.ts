// @fp/identity index — E-01 createIdentity wiring, E-02 Identity, E-15 IdentityConfig
export * from './model.js';
export * from './actions.js';
export * from './store.js';
export * from './provider.js';
export * from './authenticate.js';
export * from './authorize.js';
export * from './tenants.js';
export * from './apikeys.js';
export * from './impersonation.js';
export * from './visitor.js';
export * from './members.js';
export * from './accounts.js';
export * from './post-proof.js';
export * from './removal.js';

import type { Clock, IdGenerator, TenantId, PrincipalId, VisitorSessionId, Result } from '@fp/kernel';
import { makeError, ok, err } from '@fp/kernel';
import type { IdentityProviderAdapter, SessionToken } from './provider.js';
import type { IdentityStore } from './store.js';
import { createMemoryIdentityStore } from './store.js';
import type { Principal, Tenant, Membership } from './model.js';
import type { AuthorizationQuery, AuthorizationDecision } from './authorize.js';
import type { ProvisionTenantInput } from './tenants.js';
import type { ImpersonationGrant } from './impersonation.js';
import { FORBIDDEN_IMPERSONATION_ACTIONS } from './impersonation.js';
import { authenticateSession, authenticateApiKey } from './authenticate.js';
import { authorize as authorizeFn } from './authorize.js';
import { provisionTenant, getTenant } from './tenants.js';
import { issueApiKey, revokeApiKey, listApiKeys, rotateApiKey } from './apikeys.js';
import type { ApiKeyRecord } from './apikeys.js';
import { beginImpersonation, endImpersonation } from './impersonation.js';
import { visitorPrincipal } from './visitor.js';
import { invite, setRole, list } from './members.js';
import {
  resolveOrCreatePrincipal as resolveOrCreatePrincipalFn,
  getPrincipal as getPrincipalFn,
  findPrincipalByEmail as findPrincipalByEmailFn,
  changePrincipalEmail as changePrincipalEmailFn,
  anonymizePrincipal as anonymizePrincipalFn,
  listSoleOwnerTenants as listSoleOwnerTenantsFn,
  ensureInternalTenant as ensureInternalTenantFn,
  ensureInternalMember as ensureInternalMemberFn,
} from './post-proof.js';
import type { ResolvePrincipalInput, ResolvedPrincipal } from './post-proof.js';
import { removeMembership } from './removal.js';
import type { Role } from './model.js';
import type { Action } from './actions.js';

export interface IdentityConfig {
  sessionTtlSeconds: number;
  /** Scopes a product defines for its own API keys (for example `log:read`); an empty list means identity actions only. */
  productScopes?: readonly string[];
  apiKeyPrefixLength: number;
  apiKeySecretLength: number;
  impersonationMaxTtlSeconds: number;
  visitorTenantPrefix: string;
}

export const defaultIdentityConfig: IdentityConfig = {
  sessionTtlSeconds: 2592000,
  apiKeyPrefixLength: 8,
  apiKeySecretLength: 32,
  impersonationMaxTtlSeconds: 3600,
  visitorTenantPrefix: 'visitor_',
};

/** A tenant a principal belongs to, with the role that membership carries. */
export interface TenantMembership {
  tenant: Tenant;
  role: Role;
}

export interface Identity {
  authenticateSession(token: string): Promise<Result<Principal>>;
  authenticateApiKey(key: string): Promise<Result<{ principal: Principal; tenant: Tenant }>>;
  authorize(q: AuthorizationQuery): Promise<Result<AuthorizationDecision>>;
  provisionTenant(input: ProvisionTenantInput): Promise<Result<Tenant>>;
  getTenant(id: TenantId): Promise<Result<Tenant>>;
  issueApiKey(tenantId: TenantId, scopes: string[], createdBy?: PrincipalId): Promise<Result<{ key: string; prefix: string }>>;
  revokeApiKey(prefix: string): Promise<Result<void>>;
  beginImpersonation(operator: PrincipalId, target: TenantId, ttlSeconds: number): Promise<Result<ImpersonationGrant>>;
  endImpersonation(grantId: string): Promise<Result<void>>;
  visitorPrincipal(sessionId: VisitorSessionId): Promise<Result<{ principal: Principal; tenant: Tenant }>>;
  members: {
    invite(tenantId: TenantId, email: string, role: Role, actor: PrincipalId): Promise<Result<void>>;
    setRole(tenantId: TenantId, principalId: PrincipalId, role: Role, actor: PrincipalId): Promise<Result<void>>;
    list(tenantId: TenantId): Promise<Result<Membership[]>>;
    remove(tenantId: TenantId, principalId: PrincipalId, actor: PrincipalId): Promise<Result<void>>;
  };

  // --- the browser sign-in surface (IDN-02) -------------------------------------------
  //
  // DP-IDENTITY §2.4.4 fixes the fourteen methods above. None of them can sign a human in:
  // `authenticateSession` verifies a token nobody can mint. These are the minimum needed
  // for the sign-up / sign-in / verification / reset / sign-out lifecycle the Blueprint
  // requires of a browser (see FIXLOG F-03-01).
  /** Creates the principal if new, records a single-use link and delivers it by email. */
  sendMagicLink(email: string, purpose?: 'signup' | 'signin' | 'reset'): Promise<Result<void>>;
  /** Consumes a delivered link exactly once and returns the principal and its session. */
  completeMagicLink(token: string): Promise<Result<{ principal: Principal; session: SessionToken }>>;
  /** Invalidates every session of a principal immediately (sign out everywhere, reset). */
  signOutEverywhere(principalId: PrincipalId): Promise<Result<void>>;
  /** Every tenant a principal belongs to, with its role — the tenant switcher's source. */
  listMemberships(principalId: PrincipalId): Promise<Result<TenantMembership[]>>;
  /** Tenant API keys, secrets excluded: prefix, scopes, last use, revocation. */
  listApiKeys(tenantId: TenantId): Promise<Result<ApiKeyRecord[]>>;
  /** Revoke-then-issue; the old prefix stops authenticating immediately (IDN-N4). */
  rotateApiKey(prefix: string, tenantId: TenantId, scopes: string[], createdBy?: PrincipalId): Promise<Result<{ key: string; prefix: string }>>;
  /** The grant behind an impersonated session, for the banner and the authorize path. */
  getImpersonationGrant(grantId: string): Promise<Result<ImpersonationGrant>>;
  resolveOrCreatePrincipal(input: ResolvePrincipalInput, opts?: { store?: IdentityStore }): Promise<Result<ResolvedPrincipal>>;
  getPrincipal(principalId: PrincipalId): Promise<Result<Principal>>;
  findPrincipalByEmail(email: string): Promise<Result<Principal | null>>;
  changePrincipalEmail(principalId: PrincipalId, newEmail: string, opts?: { store?: IdentityStore }): Promise<Result<void>>;
  anonymizePrincipal(principalId: PrincipalId, opts?: { store?: IdentityStore }): Promise<Result<void>>;
  listSoleOwnerTenants(principalId: PrincipalId): Promise<Result<TenantId[]>>;
  ensureInternalTenant(input: { tenantId: string; name: string }): Promise<Result<Tenant>>;
  ensureInternalMember(tenantId: TenantId, principalId: PrincipalId): Promise<Result<void>>;
  /**
   * Decides a platform-operator action (`admin.*`).
   *
   * Operator authority is a membership of an `internal` tenant (DP-IDENTITY Alg-10 step 3),
   * not of the tenant being administered — an operator has no membership there, and that is
   * the point. Asking `authorize` with the target tenant therefore always answered
   * `no_membership`, which is why every operator route refused every operator. This asks
   * the same decision function, in the scope where the authority actually lives, and
   * reports which internal tenant granted it.
   */
  authorizeOperator(
    principal: Principal,
    action: Action,
  ): Promise<Result<AuthorizationDecision & { tenantId: TenantId | null }>>;
  /** The store this identity runs on; `createAccountAuth` keeps its documents in it. */
  readonly store?: IdentityStore;
}

export function createIdentity(
  cfg: Partial<IdentityConfig>,
  deps: { clock: Clock; ids: IdGenerator; provider: IdentityProviderAdapter; store?: IdentityStore },
): Identity {
  const config: IdentityConfig = { ...defaultIdentityConfig, ...cfg };
  // A composition with a database passes the platform store, so identity rows are durable
  // and shared by api, worker and web. Without one, an in-process table store keeps unit
  // tests and no-database compositions working.
  const store: IdentityStore = deps.store ?? createMemoryIdentityStore(deps.clock);

  const rowOrNull = async (sql: string, params: unknown[]): Promise<Record<string, unknown> | null> => {
    const rows = await store.query(sql, params);
    return rows.length > 0 ? (rows[0] as Record<string, unknown>) : null;
  };

  const toIso = (value: unknown, fallback: string): string => {
    if (value instanceof Date) return value.toISOString();
    if (typeof value === 'string') {
      const d = new Date(value);
      return Number.isNaN(d.getTime()) ? value : d.toISOString();
    }
    return fallback;
  };

  const tenantFromRow = (row: Record<string, unknown>): Tenant => ({
    tenantId: row.tenant_id as TenantId,
    kind: row.kind as Tenant['kind'],
    name: row.name as string,
    status: row.status as Tenant['status'],
    createdAt: toIso(row.created_at, deps.clock.now().toISOString()),
    deletionState: row.deletion_state as Tenant['deletionState'],
    residency: row.residency as Tenant['residency'],
  });

  const principalFromRow = (row: Record<string, unknown>): Principal => {
    const p: Principal = {
      principalId: row.principal_id as PrincipalId,
      kind: row.kind as Principal['kind'],
      displayName: row.display_name as string,
      authMethod: row.auth_method as Principal['authMethod'],
      status: row.status as Principal['status'],
    };
    if (row.email !== null && row.email !== undefined) p.email = String(row.email);
    return p;
  };

  const queryTenantForAuth = async (id: TenantId) => {
    const row = await rowOrNull('SELECT status FROM identity.tenants WHERE tenant_id=$1', [id]);
    return row === null ? null : { status: String(row.status) };
  };
  const queryTenantGeneric = async (id: TenantId) => rowOrNull('SELECT * FROM identity.tenants WHERE tenant_id = $1', [id]);
  const queryMembershipGeneric = async (principalId: PrincipalId, tenantId: TenantId) => {
    const row = await rowOrNull('SELECT role FROM identity.memberships WHERE principal_id = $1 AND tenant_id = $2', [principalId, tenantId]);
    return row === null ? null : { role: row.role as Role };
  };
  const queryApiKeyScopes = async (prefix: string) => {
    const row = await rowOrNull('SELECT * FROM identity.api_keys WHERE prefix = $1', [prefix]);
    if (row === null) return null;
    const revoked = row.revoked_at;
    return {
      tenantId: String(row.tenant_id),
      scopes: (row.scopes as string[]) ?? [],
      revokedAt: revoked === null || revoked === undefined ? null : toIso(revoked, ''),
    };
  };
  const queryPrincipal = async (id: string) =>
    rowOrNull('SELECT * FROM identity.principals WHERE principal_id = $1 OR external_id = $1', [id]);
  const queryKey = async (prefix: string) => rowOrNull('SELECT * FROM identity.api_keys WHERE prefix = $1', [prefix]);
  const queryTenantForApiKey = async (id: TenantId) => {
    const row = await queryTenantGeneric(id);
    return row === null ? null : tenantFromRow(row);
  };
  const updateLastUsed = async (prefix: string, nowIso: string) => {
    await store.query('UPDATE identity.api_keys SET last_used_at = $2 WHERE prefix = $1', [prefix, nowIso]);
  };

  const authorizeDelegated = (q: AuthorizationQuery) => {
    const impersonationGrant = (q.principal as unknown as Record<string, unknown>).__impersonationGrant as ImpersonationGrant | undefined;
    const base = {
      queryTenant: queryTenantForAuth,
      queryMembership: queryMembershipGeneric,
      queryApiKeyScopes,
      clock: deps.clock,
    };
    return impersonationGrant ? authorizeFn(q, { ...base, impersonationGrant }) : authorizeFn(q, base);
  };

  const dbUnavailable = (detail: string) =>
    err(
      makeError({
        class: 'internal',
        code: 'identity.db_unavailable',
        userMessage: 'Service temporarily unavailable.',
        operatorDetail: detail,
        retryable: true,
      }),
    );

  const notSupported = (method: string) =>
    err(
      makeError({
        class: 'internal',
        code: 'identity.provider_lacks_capability',
        userMessage: 'Sign-in is unavailable.',
        operatorDetail: `identity provider does not implement ${method}`,
        retryable: false,
      }),
    );

  const identity: Identity = {
    store,
    authenticateSession: (token: string) => authenticateSession(token, { provider: deps.provider, queryPrincipal }),
    authenticateApiKey: (key: string) =>
      authenticateApiKey(key, { queryKey, queryTenant: queryTenantForApiKey, clock: deps.clock, updateLastUsed }),
    authorize: authorizeDelegated,
    provisionTenant: (input: ProvisionTenantInput) => provisionTenant(input, { clock: deps.clock, ids: deps.ids, provider: deps.provider, store }),
    getTenant: (id: TenantId) => getTenant(id, { store }),
    issueApiKey: (tenantId: TenantId, scopes: string[], createdBy?: PrincipalId) =>
      issueApiKey(tenantId, scopes, {
        clock: deps.clock,
        ids: deps.ids,
        store,
        queryTenant: queryTenantGeneric,
        ...(config.productScopes === undefined ? {} : { allowedScopes: config.productScopes }),
        ...(createdBy === undefined ? {} : { createdBy: String(createdBy) }),
      }),
    revokeApiKey: (prefix: string) => revokeApiKey(prefix, { clock: deps.clock, store }),
    beginImpersonation: (operator: PrincipalId, target: TenantId, ttlSeconds: number) =>
      beginImpersonation(operator, target, ttlSeconds, {
        clock: deps.clock,
        ids: deps.ids,
        store,
        queryPrincipal,
        queryMembership: queryMembershipGeneric,
        queryTenant: queryTenantGeneric,
      }),
    endImpersonation: (grantId: string) => endImpersonation(grantId, { clock: deps.clock, store }),
    visitorPrincipal: (sessionId: VisitorSessionId) => visitorPrincipal(sessionId, { clock: deps.clock, ids: deps.ids, store }),
    members: {
      invite: (tenantId: TenantId, email: string, role: Role, actor: PrincipalId) =>
        invite(tenantId, email, role, actor, {
          clock: deps.clock,
          provider: deps.provider,
          queryTenant: queryTenantGeneric,
          queryMembership: queryMembershipGeneric,
          store,
          authorize: authorizeDelegated,
        }),
      setRole: (tenantId: TenantId, principalId: PrincipalId, role: Role, actor: PrincipalId) =>
        setRole(tenantId, principalId, role, actor, {
          clock: deps.clock,
          provider: deps.provider,
          queryTenant: queryTenantGeneric,
          queryMembership: queryMembershipGeneric,
          store,
          authorize: authorizeDelegated,
        }),
      list: (tenantId: TenantId) => list(tenantId, { store }),
      remove: (tenantId: TenantId, principalId: PrincipalId, actor: PrincipalId) =>
        removeMembership(tenantId, principalId, actor, { store, authorize: (q) => identity.authorize(q) }),
    },

    resolveOrCreatePrincipal: (input: ResolvePrincipalInput, opts?: { store?: IdentityStore }) =>
      resolveOrCreatePrincipalFn(input, { clock: deps.clock, ids: deps.ids, store: opts?.store ?? store }),
    getPrincipal: (principalId: PrincipalId) => getPrincipalFn(principalId, { store }),
    findPrincipalByEmail: (email: string) => findPrincipalByEmailFn(email, { store }),
    changePrincipalEmail: (principalId: PrincipalId, newEmail: string, opts?: { store?: IdentityStore }) =>
      changePrincipalEmailFn(principalId, newEmail, { store: opts?.store ?? store }),
    anonymizePrincipal: (principalId: PrincipalId, opts?: { store?: IdentityStore }) =>
      anonymizePrincipalFn(principalId, { store: opts?.store ?? store }),
    listSoleOwnerTenants: (principalId: PrincipalId) => listSoleOwnerTenantsFn(principalId, { store }),
    ensureInternalTenant: (input: { tenantId: string; name: string }) => ensureInternalTenantFn(input, { clock: deps.clock, store }),
    ensureInternalMember: (tenantId: TenantId, principalId: PrincipalId) =>
      ensureInternalMemberFn(tenantId, principalId, { clock: deps.clock, store }),

    sendMagicLink: async (email: string, purpose: 'signup' | 'signin' | 'reset' = 'signin') => deps.provider.sendMagicLink(email, purpose),

    completeMagicLink: async (token: string) => {
      if (deps.provider.consumeMagicLink === undefined) return notSupported('consumeMagicLink') as Result<never>;
      const consumed = await deps.provider.consumeMagicLink(token);
      if (consumed.status !== 'ok') return consumed as unknown as Result<{ principal: Principal; session: SessionToken }>;
      let row: Record<string, unknown> | null;
      try {
        row = await queryPrincipal(consumed.value.externalId);
      } catch (e) {
        return dbUnavailable('completeMagicLink: principal lookup failed ' + String(e)) as Result<never>;
      }
      if (row === null) {
        return err(
          makeError({
            class: 'authorization',
            code: 'identity.principal_not_found',
            userMessage: 'Sign-in link is no longer valid. Request a new one.',
            operatorDetail: 'completeMagicLink: no principal for ' + consumed.value.externalId,
            retryable: false,
          }),
        ) as Result<never>;
      }
      return ok({ principal: principalFromRow(row), session: consumed.value.session });
    },

    signOutEverywhere: async (principalId: PrincipalId) => {
      if (deps.provider.revokeSessions === undefined) return notSupported('revokeSessions') as Result<never>;
      return deps.provider.revokeSessions(principalId as unknown as string);
    },

    listMemberships: async (principalId: PrincipalId) => {
      try {
        const rows = (await store.query('SELECT * FROM identity.memberships WHERE principal_id = $1', [principalId])) as Record<string, unknown>[];
        const out: TenantMembership[] = [];
        for (const m of rows) {
          const tenantRow = await queryTenantGeneric(m.tenant_id as TenantId);
          if (tenantRow === null) continue;
          out.push({ tenant: tenantFromRow(tenantRow), role: m.role as Role });
        }
        return ok(out);
      } catch (e) {
        return dbUnavailable('listMemberships: ' + String(e)) as Result<never>;
      }
    },

    listApiKeys: (tenantId: TenantId) => listApiKeys(tenantId, { store }),

    rotateApiKey: (prefix: string, tenantId: TenantId, scopes: string[], createdBy?: PrincipalId) =>
      rotateApiKey(prefix, tenantId, scopes, {
        clock: deps.clock,
        ids: deps.ids,
        store,
        queryTenant: queryTenantGeneric,
        ...(createdBy === undefined ? {} : { createdBy: String(createdBy) }),
      }),

    authorizeOperator: async (principal: Principal, action: Action) => {
      let membershipRows: Record<string, unknown>[];
      try {
        membershipRows = (await store.query('SELECT * FROM identity.memberships WHERE principal_id = $1', [
          principal.principalId,
        ])) as Record<string, unknown>[];
      } catch (e) {
        return dbUnavailable('authorizeOperator: ' + String(e)) as Result<never>;
      }
      let lastDecision: AuthorizationDecision = { allowed: false, reasonCode: 'no_membership' };
      for (const row of membershipRows) {
        const tenantRow = await queryTenantGeneric(row.tenant_id as TenantId);
        if (tenantRow === null || tenantRow.kind !== 'internal') continue;
        const decision = await authorizeDelegated({ principal, tenantId: tenantRow.tenant_id as TenantId, action });
        if (decision.status !== 'ok') return decision as unknown as Result<never>;
        lastDecision = decision.value;
        if (decision.value.allowed) {
          return ok({ ...decision.value, tenantId: tenantRow.tenant_id as TenantId });
        }
      }
      return ok({ ...lastDecision, tenantId: null });
    },

    getImpersonationGrant: async (grantId: string) => {
      let row: Record<string, unknown> | null;
      try {
        row = await rowOrNull('SELECT * FROM identity.impersonation_grants WHERE grant_id = $1', [grantId]);
      } catch (e) {
        return dbUnavailable('getImpersonationGrant: ' + String(e)) as Result<never>;
      }
      if (row === null) {
        return err(
          makeError({
            class: 'not_found',
            code: 'identity.grant_not_found',
            userMessage: 'Impersonation session not found.',
            operatorDetail: 'getImpersonationGrant: no grant ' + grantId,
            retryable: false,
          }),
        ) as Result<never>;
      }
      const forbidden = Array.isArray(row.forbidden_actions)
        ? (row.forbidden_actions as Action[])
        : [...FORBIDDEN_IMPERSONATION_ACTIONS];
      return ok({
        grantId: String(row.grant_id),
        operator: row.operator_id as PrincipalId,
        tenantId: row.tenant_id as TenantId,
        expiresAt: toIso(row.expires_at, deps.clock.now().toISOString()),
        forbiddenActions: forbidden,
        ...(row.ended_at === null || row.ended_at === undefined ? {} : { endedAt: toIso(row.ended_at, '') }),
      } as ImpersonationGrant);
    },
  };

  (identity as unknown as Record<string, unknown>).__config = config;
  return identity;
}
