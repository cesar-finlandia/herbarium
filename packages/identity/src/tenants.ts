// @fp/identity tenants — WU-08 provisionTenant, getTenant, status machines
import { z } from 'zod';
import { asTenantId } from '@fp/kernel';
import { makeError, ok, err } from '@fp/kernel';
import type { Result, Clock, IdGenerator, TenantId } from '@fp/kernel';
import { tenantSchema } from './model.js';
import type { Tenant } from './model.js';
import type { IdentityProviderAdapter } from './provider.js';
import type { IdentityStore } from './store.js';

export interface ProvisionTenantInput {
  name: string;
  kind: Tenant['kind'];
  ownerEmail: string;
  residency: Tenant['residency'];
  ownerPrincipalId?: string;
}

/**
 * Alg-06 — provision a tenant with its owner in one atomic step.
 *
 * The tenant row, the owner principal and the owner membership are one unit: a tenant
 * without an owner violates the invariant in DP-IDENTITY §5.1.3 and cannot be administered
 * by anyone. When the store can open a transaction the three writes run inside it; the
 * `BEGIN`/`COMMIT` statement pair remains only for stores that cannot, because on a
 * connection pool those statements can land on different connections and guarantee nothing.
 */
export async function provisionTenant(
  input: ProvisionTenantInput,
  deps: { clock: Clock; ids: IdGenerator; provider: IdentityProviderAdapter; store: IdentityStore },
): Promise<Result<Tenant>> {
  const trimmedName = typeof input.name === 'string' ? input.name.trim() : '';
  if (trimmedName.length < 1 || trimmedName.length > 128) {
    return err(
      makeError({
        class: 'validation',
        code: 'identity.invalid_tenant_name',
        userMessage: 'Invalid tenant name.',
        operatorDetail: 'provisionTenant: name length ' + trimmedName.length + ' out of bounds 1..128',
        retryable: false,
      }),
    );
  }
  const kindParsed = z.enum(['customer', 'client', 'visitor', 'internal']).safeParse(input.kind);
  if (!kindParsed.success) {
    return err(
      makeError({
        class: 'validation',
        code: 'identity.invalid_tenant_name',
        userMessage: 'Invalid tenant kind.',
        operatorDetail: 'provisionTenant: invalid kind ' + String(input.kind),
        retryable: false,
      }),
    );
  }
  if (typeof input.ownerEmail !== 'string' || !/^[^@]+@[^@]+\.[^@]+$/.test(input.ownerEmail) || input.ownerEmail.length < 3 || input.ownerEmail.length > 254) {
    return err(
      makeError({
        class: 'validation',
        code: 'identity.invalid_owner_email',
        userMessage: 'Invalid owner email.',
        operatorDetail: 'provisionTenant: invalid ownerEmail ' + String(input.ownerEmail),
        retryable: false,
      }),
    );
  }
  const residencyParsed = z.enum(['eu', 'us', 'unspecified']).safeParse(input.residency);
  if (!residencyParsed.success) {
    return err(
      makeError({
        class: 'validation',
        code: 'identity.invalid_tenant_name',
        userMessage: 'Invalid residency.',
        operatorDetail: 'provisionTenant: invalid residency ' + String(input.residency),
        retryable: false,
      }),
    );
  }
  const tenantId = deps.ids.next('ten').toLowerCase();
  if (tenantId.length > 64 || !/^[a-z0-9][a-z0-9_-]{2,63}$/.test(tenantId)) {
    return err(
      makeError({
        class: 'internal',
        code: 'identity.invalid_tenant_id_generated',
        userMessage: 'Failed to generate tenant identifier.',
        operatorDetail: 'provisionTenant: generated tenantId ' + tenantId + ' invalid',
        retryable: false,
      }),
    );
  }
  const nowIso = deps.clock.now().toISOString();

  const writeAll = async (store: IdentityStore): Promise<Result<Tenant>> => {
    await store.query(
      "INSERT INTO identity.tenants (tenant_id, kind, name, status, deletion_state, residency, created_at) VALUES ($1,$2,$3,'active','none',$4,$5)",
      [tenantId, input.kind, trimmedName, input.residency, nowIso],
    );
    let ownerPrincipalId: string;
    if (typeof input.ownerPrincipalId === 'string' && input.ownerPrincipalId.length > 0) {
      const ownerRows = await store.query('SELECT * FROM identity.principals WHERE principal_id = $1', [input.ownerPrincipalId]);
      if (ownerRows.length === 0) {
        return err(
          makeError({
            class: 'internal',
            code: 'identity.owner_lookup_failed',
            userMessage: 'Failed to provision tenant.',
            operatorDetail: 'provisionTenant: owner principal lookup returned no row for ' + input.ownerPrincipalId,
            retryable: false,
          }),
        );
      }
      const ownerEmail = (ownerRows[0] as Record<string, unknown>).email;
      if (typeof ownerEmail !== 'string' || ownerEmail.toLowerCase() !== input.ownerEmail.toLowerCase()) {
        return err(
          makeError({
            class: 'validation',
            code: 'identity.owner_email_mismatch',
            userMessage: 'Invalid owner email.',
            operatorDetail: 'provisionTenant: owner email mismatch for ' + input.ownerPrincipalId,
            retryable: false,
          }),
        );
      }
      ownerPrincipalId = input.ownerPrincipalId;
    } else {
      const created = await deps.provider.createUser(input.ownerEmail);
      if (created.status !== 'ok') {
        return created.status === 'error'
          ? (created as unknown as Result<Tenant>)
          : err(
              makeError({
                class: 'internal',
                code: 'identity.create_user_failed',
                userMessage: 'Failed to create owner principal.',
                operatorDetail: 'provisionTenant: provider.createUser degraded',
                retryable: false,
              }),
            );
      }
      const rows = await store.query('SELECT principal_id FROM identity.principals WHERE email = $1', [input.ownerEmail]);
      ownerPrincipalId =
        rows.length > 0 ? String((rows[0] as Record<string, unknown>).principal_id) : created.value.externalId;
    }
    if (ownerPrincipalId.length === 0) {
      return err(
        makeError({
          class: 'internal',
          code: 'identity.owner_lookup_failed',
          userMessage: 'Failed to provision tenant.',
          operatorDetail: 'provisionTenant: owner principal lookup returned no row',
          retryable: false,
        }),
      );
    }
    await store.query(
      "INSERT INTO identity.memberships (principal_id, tenant_id, role, granted_by, granted_at) VALUES ($1,$2,'owner',$1, $3)",
      [ownerPrincipalId, tenantId, nowIso],
    );
    const tenant: Tenant = {
      tenantId: tenantId as TenantId,
      kind: input.kind,
      name: trimmedName,
      status: 'active',
      createdAt: nowIso,
      deletionState: 'none',
      residency: input.residency,
    };
    const parsed = tenantSchema.safeParse(tenant);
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
    return ok(tenant);
  };

  const failed = (e: unknown): Result<Tenant> => {
    const msg = String(e);
    if (/duplicate|unique|conflict/i.test(msg)) {
      return err(
        makeError({
          class: 'conflict',
          code: 'identity.tenant_conflict',
          userMessage: 'Tenant already exists.',
          operatorDetail: 'provisionTenant: duplicate tenant_id ' + tenantId + ' ' + msg,
          retryable: false,
        }),
      );
    }
    return err(
      makeError({
        class: 'internal',
        code: 'identity.db_unavailable',
        userMessage: 'Service temporarily unavailable.',
        operatorDetail: 'provisionTenant: transaction failed ' + msg,
        retryable: true,
      }),
    );
  };

  if (typeof deps.store.tx === 'function') {
    try {
      // A failure *result* — not only a thrown error — must undo the tenant row, so it is
      // thrown as a marker and unwrapped here.
      return await deps.store.tx<Result<Tenant>>(async (txStore: IdentityStore): Promise<Result<Tenant>> => {
        const res = await writeAll(txStore);
        if (res.status !== 'ok') throw { __provisionTenantFailure: res };
        return res;
      });
    } catch (e) {
      if (e !== null && typeof e === 'object' && '__provisionTenantFailure' in (e as Record<string, unknown>)) {
        return (e as { __provisionTenantFailure: Result<Tenant> }).__provisionTenantFailure;
      }
      return failed(e);
    }
  }

  try {
    await deps.store.query('BEGIN', []);
  } catch (e) {
    return failed(e);
  }
  try {
    const res = await writeAll(deps.store);
    await deps.store.query(res.status === 'ok' ? 'COMMIT' : 'ROLLBACK', []);
    return res;
  } catch (e) {
    try {
      await deps.store.query('ROLLBACK', []);
    } catch {}
    return failed(e);
  }
}

export async function getTenant(id: TenantId, deps: { store: IdentityStore }): Promise<Result<Tenant>> {
  const validated = asTenantId(id as string);
  if (validated.status === 'error') {
    return err(
      makeError({
        class: 'validation',
        code: 'identity.invalid_tenant_name',
        userMessage: 'Invalid tenant identifier.',
        operatorDetail: validated.error.operatorDetail,
        retryable: false,
      }),
    );
  }
  let rows: unknown[];
  try {
    rows = await deps.store.query('SELECT * FROM identity.tenants WHERE tenant_id = $1', [id]);
  } catch (e) {
    return err(
      makeError({
        class: 'internal',
        code: 'identity.db_unavailable',
        userMessage: 'Service temporarily unavailable.',
        operatorDetail: 'getTenant: query failed ' + String(e),
        retryable: true,
      }),
    );
  }
  if (!rows || rows.length === 0) {
    return err(
      makeError({
        class: 'not_found',
        code: 'identity.tenant_not_found',
        userMessage: 'Tenant not found.',
        operatorDetail: 'getTenant: no row for ' + String(id),
        retryable: false,
      }),
    );
  }
  const row = rows[0] as Record<string, unknown>;
  const createdAtRaw = row.created_at ?? row.createdAt;
  let createdAtIso: string;
  if (createdAtRaw instanceof Date) {
    createdAtIso = (createdAtRaw as Date).toISOString();
  } else if (typeof createdAtRaw === 'string') {
    const d = new Date(createdAtRaw as string);
    createdAtIso = isNaN(d.getTime()) ? String(createdAtRaw) : d.toISOString();
  } else {
    createdAtIso = new Date().toISOString();
  }
  const tenant: Tenant = {
    tenantId: (row.tenant_id as string ?? row.tenantId as string) as TenantId,
    kind: row.kind as Tenant['kind'],
    name: row.name as string,
    status: row.status as Tenant['status'],
    createdAt: createdAtIso,
    deletionState: (row.deletion_state as string ?? row.deletionState as string) as Tenant['deletionState'],
    residency: row.residency as Tenant['residency'],
  };
  const parsed = tenantSchema.safeParse(tenant);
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
}

export function transitionTenantStatus(from: Tenant['status'], to: Tenant['status']): Result<void> {
  if (from === to) return ok(undefined);
  const allowed: Record<Tenant['status'], readonly Tenant['status'][] > = {
    active: ['past_due','restricted','cancelled','deleting'],
    past_due: ['restricted','active','cancelled','deleting'],
    restricted: ['active','cancelled','deleting'],
    cancelled: ['deleting'],
    deleting: []
  };
  const next = allowed[from] ?? [];
  if ((next as readonly string[]).includes(to)) return ok(undefined);
  return err(
    makeError({
      class: 'conflict',
      code: 'identity.illegal_status_transition',
      userMessage: 'Cannot move tenant from ' + from + ' to ' + to + '.',
      operatorDetail: 'transitionTenantStatus: illegal ' + from + ' -> ' + to,
      retryable: false,
    }),
  );
}

export function transitionDeletionState(from: Tenant['deletionState'], to: Tenant['deletionState']): Result<void> {
  if (from === to) return ok(undefined);
  const allowed: Record<Tenant['deletionState'], readonly Tenant['deletionState'][] > = {
    none: ['requested'],
    requested: ['grace'],
    grace: ['deleting'],
    deleting: ['verified'],
    verified: []
  };
  const next = allowed[from] ?? [];
  if ((next as readonly string[]).includes(to)) return ok(undefined);
  return err(
    makeError({
      class: 'conflict',
      code: 'identity.illegal_status_transition',
      userMessage: 'Cannot move tenant from ' + from + ' to ' + to + '.',
      operatorDetail: 'transitionDeletionState: illegal ' + from + ' -> ' + to,
      retryable: false,
    }),
  );
}
