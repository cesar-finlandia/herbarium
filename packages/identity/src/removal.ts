// @fp/identity removal - tenant-scoped membership removal (LOGIN-COMPAT-05)
import type { Result, TenantId, PrincipalId } from '@fp/kernel';
import { asTenantId, asPrincipalId, makeError, ok, err } from '@fp/kernel';
import type { IdentityStore } from './store.js';
import type { AuthorizationQuery, AuthorizationDecision } from './authorize.js';
import type { Principal } from './model.js';

export async function removeMembership(
  tenantId: TenantId,
  principalId: PrincipalId,
  actor: PrincipalId,
  deps: {
    store: IdentityStore;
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
  const pIdRes = asPrincipalId(principalId as string);
  if (pIdRes.status === 'error') {
    return err(
      makeError({
        class: 'validation',
        code: 'identity.invalid_principal_id',
        userMessage: 'Invalid principal identifier.',
        operatorDetail: pIdRes.error.operatorDetail,
        retryable: false,
      }),
    );
  }

  const notAllowed = () =>
    err(
      makeError({
        class: 'authorization',
        code: 'identity.not_authorized_to_remove',
        userMessage: 'Not authorized to remove members.',
        operatorDetail: 'removeMembership: actor ' + String(actor) + ' not authorized for tenant ' + String(tenantId),
        retryable: false,
      }),
    );

  if (actor !== principalId) {
    let actorRows: unknown[];
    try {
      actorRows = await deps.store.query('SELECT * FROM identity.principals WHERE principal_id = $1', [actor]);
    } catch (e) {
      return err(
        makeError({
          class: 'internal',
          code: 'identity.db_unavailable',
          userMessage: 'Service temporarily unavailable.',
          operatorDetail: 'removeMembership: actor lookup failed ' + String(e),
          retryable: true,
        }),
      );
    }
    if (actorRows.length === 0) return notAllowed() as Result<void>;
    const r = actorRows[0] as Record<string, unknown>;
    const actorPrincipal: Principal = {
      principalId: actor,
      kind: (r.kind ?? 'user') as Principal['kind'],
      displayName: String(r.display_name ?? actor),
      authMethod: (r.auth_method ?? 'passwordless') as Principal['authMethod'],
      status: (r.status ?? 'active') as Principal['status'],
      ...(r.email === null || r.email === undefined ? {} : { email: String(r.email) }),
    };
    let authRes: Result<AuthorizationDecision>;
    try {
      authRes = await deps.authorize({ principal: actorPrincipal, tenantId, action: 'member.write' });
    } catch (e) {
      return err(
        makeError({
          class: 'internal',
          code: 'identity.db_unavailable',
          userMessage: 'Service temporarily unavailable.',
          operatorDetail: 'removeMembership: authorize threw ' + String(e),
          retryable: true,
        }),
      );
    }
    if (authRes.status !== 'ok' || !authRes.value.allowed) {
      if (authRes.status === 'error') return authRes as unknown as Result<void>;
      return notAllowed() as Result<void>;
    }
  }

  let memberRows: unknown[];
  try {
    memberRows = await deps.store.query('SELECT role FROM identity.memberships WHERE principal_id = $1 AND tenant_id = $2', [principalId, tenantId]);
  } catch (e) {
    return err(
      makeError({
        class: 'internal',
        code: 'identity.db_unavailable',
        userMessage: 'Service temporarily unavailable.',
        operatorDetail: 'removeMembership: membership lookup failed ' + String(e),
        retryable: true,
      }),
    );
  }
  if (memberRows.length === 0) {
    return err(
      makeError({
        class: 'not_found',
        code: 'identity.membership_not_found',
        userMessage: 'Membership not found.',
        operatorDetail: 'removeMembership: no membership for ' + String(principalId) + ' in ' + String(tenantId),
        retryable: false,
      }),
    );
  }

  if (String((memberRows[0] as Record<string, unknown>).role) === 'owner') {
    let countRows: unknown[];
    try {
      countRows = await deps.store.query("SELECT COUNT(*) FROM identity.memberships WHERE tenant_id = $1 AND role = 'owner'", [tenantId]);
    } catch (e) {
      return err(
        makeError({
          class: 'internal',
          code: 'identity.db_unavailable',
          userMessage: 'Service temporarily unavailable.',
          operatorDetail: 'removeMembership: owner count failed ' + String(e),
          retryable: true,
        }),
      );
    }
    const raw = (countRows[0] as Record<string, unknown> | undefined)?.count;
    const count = typeof raw === 'number' ? raw : Number(raw);
    if (count === 1) {
      return err(
        makeError({
          class: 'conflict',
          code: 'identity.last_owner',
          userMessage: 'A tenant must keep at least one owner.',
          operatorDetail: 'removeMembership: last owner guard tenant ' + String(tenantId),
          retryable: false,
        }),
      );
    }
  }

  try {
    await deps.store.query('DELETE FROM identity.memberships WHERE principal_id = $1 AND tenant_id = $2', [principalId, tenantId]);
  } catch (e) {
    return err(
      makeError({
        class: 'internal',
        code: 'identity.db_unavailable',
        userMessage: 'Service temporarily unavailable.',
        operatorDetail: 'removeMembership: delete failed ' + String(e),
        retryable: true,
      }),
    );
  }
  return ok(undefined);
}
