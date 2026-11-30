// @fp/identity authorize — Alg-05 single function
import { asTenantId } from '@fp/kernel';
import type { TenantId, PrincipalId, Clock } from '@fp/kernel';
import { makeError, ok, err } from '@fp/kernel';
import type { Result } from '@fp/kernel';
import { principalSchema } from './model.js';
import type { Principal, Role } from './model.js';
import { actionSchema, ROLE_PERMISSIONS } from './actions.js';
import type { Action } from './actions.js';
import type { ImpersonationGrant } from './impersonation.js';

export interface AuthorizationQuery {
  principal: Principal;
  tenantId: TenantId;
  action: Action;
  resource?: { kind: string; id: string };
}

export interface AuthorizationDecision {
  allowed: boolean;
  reasonCode: 'ok' | 'no_membership' | 'role_insufficient' | 'tenant_suspended' | 'impersonation_forbidden_action' | 'apikey_scope_missing';
}

export const TENANT_SUSPENDED_STATUSES = ['restricted', 'cancelled', 'deleting'] as const;

export const SUSPENDED_EXCEPTION_ACTIONS: readonly Action[] = ['data.export', 'data.delete', 'billing.read', 'member.read'];

export async function authorize(
  q: AuthorizationQuery,
  deps: {
    queryTenant: (id: TenantId) => Promise<{ status: string } | null>;
    queryMembership: (principalId: PrincipalId, tenantId: TenantId) => Promise<{ role: Role } | null>;
    /**
     * The key behind an `api_key` principal: which tenant it belongs to, what it may do,
     * and whether it has been revoked. Scopes alone are not enough — a key must not be
     * able to act on a tenant other than its own.
     */
    queryApiKeyScopes: (prefix: string) => Promise<{ tenantId: string; scopes: string[]; revokedAt: string | null } | string[] | null>;
    clock: Clock;
    impersonationGrant?: ImpersonationGrant;
  },
): Promise<Result<AuthorizationDecision>> {
  try {
    // 1. Validate principal via principalSchema.safeParse -> validation invalid_principal err.
    const principalParsed = principalSchema.safeParse(q.principal);
    if (!principalParsed.success) {
      return err(
        makeError({
          class: 'validation',
          code: 'identity.invalid_principal',
          userMessage: 'Invalid principal.',
          operatorDetail: principalParsed.error.issues.map((i) => i.path.join('.') + ': ' + i.message).join('; '),
          retryable: false,
        }),
      );
    }
    // 2. Validate tenantId via asTenantId -> validation invalid_tenant_id.
    const tenantIdResult = asTenantId(q.tenantId as string);
    if (tenantIdResult.status === 'error') {
      return err(
        makeError({
          class: 'validation',
          code: 'identity.invalid_tenant_id',
          userMessage: 'Invalid tenant identifier.',
          operatorDetail: tenantIdResult.error.operatorDetail,
          retryable: false,
        }),
      );
    }
    // 3. Validate action via actionSchema.safeParse -> validation invalid_action.
    const actionParsed = actionSchema.safeParse(q.action);
    if (!actionParsed.success) {
      return err(
        makeError({
          class: 'validation',
          code: 'identity.invalid_action',
          userMessage: 'Invalid action.',
          operatorDetail: actionParsed.error.issues.map((i) => i.path.join('.') + ': ' + i.message).join('; '),
          retryable: false,
        }),
      );
    }
    // 4. Fetch tenant SELECT status WHERE tenant_id=$1; if no row -> ok({allowed:false, reasonCode:'no_membership'}) (do not leak existence).
    let tenant: { status: string } | null;
    try {
      tenant = await deps.queryTenant(q.tenantId);
    } catch (e) {
      return err(
        makeError({
          class: 'internal',
          code: 'identity.db_unavailable',
          userMessage: 'Service temporarily unavailable.',
          operatorDetail: 'authorize: queryTenant threw ' + String(e),
          retryable: true,
        }),
      );
    }
    if (!tenant) {
      return ok({ allowed: false, reasonCode: 'no_membership' });
    }
    // 5. If tenant.status in TENANT_SUSPENDED_STATUSES -> check exception: if action in SUSPENDED_EXCEPTION_ACTIONS AND role of principal (fetch membership role) is owner or admin then fall through; otherwise return ok tenant_suspended immediately before membership/role checks.
    if ((TENANT_SUSPENDED_STATUSES as readonly string[]).includes(tenant.status)) {
      if ((SUSPENDED_EXCEPTION_ACTIONS as readonly string[]).includes(q.action)) {
        let suspendedMembership: { role: Role } | null = null;
        try {
          suspendedMembership = await deps.queryMembership(q.principal.principalId as PrincipalId, q.tenantId);
        } catch (e) {
          return err(
            makeError({
              class: 'internal',
              code: 'identity.db_unavailable',
              userMessage: 'Service temporarily unavailable.',
              operatorDetail: 'authorize: queryMembership (suspended check) threw ' + String(e),
              retryable: true,
            }),
          );
        }
        if (suspendedMembership && (suspendedMembership.role === 'owner' || suspendedMembership.role === 'admin')) {
          // fall through to remaining checks
        } else {
          return ok({ allowed: false, reasonCode: 'tenant_suspended' });
        }
      } else {
        return ok({ allowed: false, reasonCode: 'tenant_suspended' });
      }
    }
    // 6. Impersonation: a grant applies only to the tenant it names — an operator acting
    //    inside their own tenant is an ordinary principal, and a grant for tenant A must
    //    not restrict, or widen, anything in tenant B.
    const grantForThisTenant =
      deps.impersonationGrant !== undefined && String(deps.impersonationGrant.tenantId) === String(q.tenantId)
        ? deps.impersonationGrant
        : undefined;
    let impersonating = false;
    if (grantForThisTenant) {
      const grant = grantForThisTenant;
      if ((grant.forbiddenActions as readonly string[]).includes(q.action)) {
        return ok({ allowed: false, reasonCode: 'impersonation_forbidden_action' });
      }
      const expiresMs = Date.parse(grant.expiresAt);
      if (!Number.isNaN(expiresMs) && deps.clock.now().getTime() > expiresMs) {
        return ok({ allowed: false, reasonCode: 'no_membership' });
      }
      if (Number.isNaN(expiresMs)) {
        return ok({ allowed: false, reasonCode: 'no_membership' });
      }
      if (grant.endedAt !== undefined) {
        return ok({ allowed: false, reasonCode: 'no_membership' });
      }
      impersonating = true;
    }
    // 7a. An API key is not a member of anything: its authority is the scopes it was
    //     issued with, inside the one tenant it belongs to (`IDN-04`). Looking for a
    //     membership row for the synthetic `ak_…` principal found none and refused every
    //     key ever issued. The tenant check is what keeps a key to its own tenant.
    if (q.principal.kind === 'api_key') {
      const rawId = q.principal.principalId as string;
      const prefix = rawId.startsWith('ak_') ? rawId.slice(3) : rawId;
      let record: { tenantId: string; scopes: string[]; revokedAt: string | null } | string[] | null;
      try {
        record = await deps.queryApiKeyScopes(prefix);
      } catch (e) {
        return err(
          makeError({
            class: 'internal',
            code: 'identity.db_unavailable',
            userMessage: 'Service temporarily unavailable.',
            operatorDetail: 'authorize: queryApiKeyScopes threw ' + String(e),
            retryable: true,
          }),
        );
      }
      if (record === null) return ok({ allowed: false, reasonCode: 'no_membership' });
      const scopes = Array.isArray(record) ? record : record.scopes;
      if (!Array.isArray(record)) {
        if (record.revokedAt !== null && record.revokedAt !== undefined) {
          return ok({ allowed: false, reasonCode: 'no_membership' });
        }
        if (String(record.tenantId) !== String(q.tenantId)) {
          return ok({ allowed: false, reasonCode: 'no_membership' });
        }
      }
      if (!Array.isArray(scopes) || !scopes.includes(q.action)) {
        return ok({ allowed: false, reasonCode: 'apikey_scope_missing' });
      }
      return ok({ allowed: true, reasonCode: 'ok' });
    }

    // 7b. Fetch membership SELECT role WHERE principal_id and tenant_id; if no row -> ok no_membership (a visitor principal flows through its real membership row, no bypass).
    let membership: { role: Role } | null;
    try {
      membership = await deps.queryMembership(q.principal.principalId as PrincipalId, q.tenantId);
    } catch (e) {
      return err(
        makeError({
          class: 'internal',
          code: 'identity.db_unavailable',
          userMessage: 'Service temporarily unavailable.',
          operatorDetail: 'authorize: queryMembership threw ' + String(e),
          retryable: true,
        }),
      );
    }
    if (!membership) {
      // An operator impersonating a tenant has no membership in it — that is the point of
      // impersonation. The grant stands in for one, at `admin` and never `owner`, so the
      // support case ("see what the customer sees, fix what they cannot") is possible
      // while the forbidden actions checked above stay out of reach (`IDN-06`).
      if (!impersonating) {
        return ok({ allowed: false, reasonCode: 'no_membership' });
      }
      membership = { role: 'admin' };
    }
    // 9. Lookup allowedActions = ROLE_PERMISSIONS[membership.role]; if includes action -> ok allowed true reasonCode ok else role_insufficient.
    const allowedActions = (ROLE_PERMISSIONS as Record<string, readonly string[]>)[membership.role] ?? [];
    if ((allowedActions as readonly string[]).includes(q.action)) {
      return ok({ allowed: true, reasonCode: 'ok' });
    }
    return ok({ allowed: false, reasonCode: 'role_insufficient' });
    // 10. No audit write inside authorize.
    // 11. On DB failure return err internal identity.db_unavailable retryable true. Never throw; always Result.
  } catch (e) {
    return err(
      makeError({
        class: 'internal',
        code: 'identity.db_unavailable',
        userMessage: 'Service temporarily unavailable.',
        operatorDetail: 'authorize: unexpected throw ' + String(e),
        retryable: true,
      }),
    );
  }
}
