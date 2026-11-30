// @fp/data db-port — tenant-scoped DbPort per DP-DATA §5.3, §6 Alg-04
import type { DbPort } from '@fp/contract';
import type { TenantId, ProductId } from '@fp/kernel';
import type { EntityDeclaration } from '@fp/contract';
import type { Result } from '@fp/kernel';
import { ok, err, makeError } from '@fp/kernel';
import postgres from 'postgres';
import { withTenant } from './connection.js';

const entityNameRegex = /^[a-z][a-z0-9_]{2,63}$/;
const orderByRegex = /^[a-z_]+ (ASC|DESC)$/i;

function mapPgError(e: unknown): import('@fp/kernel').PlatformError {
  const code = (e as { code?: string })?.code;
  const message = (e as { message?: string })?.message ?? String(e);
  if (code === '23505') {
    return makeError({
      class: 'conflict',
      code: 'data.conflict',
      userMessage: 'Record already exists.',
      operatorDetail: `postgres 23505: ${message}`,
      retryable: false,
      cause: e,
    });
  }
  if (code === '23503') {
    return makeError({
      class: 'validation',
      code: 'data.foreign_key',
      userMessage: 'Invalid reference.',
      operatorDetail: `postgres 23503: ${message}`,
      retryable: false,
      cause: e,
    });
  }
  return makeError({
    class: 'internal',
    code: 'data.query_failed',
    userMessage: 'Internal error.',
    operatorDetail: `postgres query failed: ${message}`,
    retryable: false,
    cause: e,
  });
}

function toIsoRows(rows: Record<string, unknown>[]): Record<string, unknown>[] {
  return rows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      out[k] = v instanceof Date ? v.toISOString() : v;
    }
    return out;
  });
}

export function createDbPort(
  pool: ReturnType<typeof postgres>,
  tenantId: TenantId,
  productId: ProductId,
  entityMap: ReadonlyMap<string, EntityDeclaration>,
): DbPort {
  // productId is closed over for future key namespacing consistency — not used in SQL per DP-DATA Alg-04
  void productId;
  // TenantId is injected via withTenant SET LOCAL app.tenant_id — caller cannot supply tenant_id
  const tenantIdStr = tenantId as unknown as string;

  async function insert(entity: string, row: Record<string, unknown>): Promise<Result<{ id: string }>> {
    if (!entityMap.has(entity)) {
      return err(
        makeError({
          class: 'validation',
          code: 'data.unknown_entity',
          userMessage: 'Unknown entity.',
          operatorDetail: `DbPort: entity ${entity} not registered via registerEntities`,
          retryable: false,
        }),
      );
    }
    if (!entityNameRegex.test(entity)) {
      return err(
        makeError({
          class: 'validation',
          code: 'data.unknown_entity',
          userMessage: 'Unknown entity.',
          operatorDetail: `DbPort: entity ${entity} not registered via registerEntities`,
          retryable: false,
        }),
      );
    }
    if (row !== null && typeof row === 'object' && 'tenant_id' in row) {
      return err(
        makeError({
          class: 'validation',
          code: 'data.tenant_id_injected',
          userMessage: 'Cannot set tenant_id.',
          operatorDetail: `DbPort insert: tenant_id must not be supplied for ${entity}`,
          retryable: false,
        }),
      );
    }
    const decl = entityMap.get(entity)!;
    const allowedInsert = new Set(decl.columns.map((c) => c.name));
    for (const k of Object.keys(row)) {
      if (!allowedInsert.has(k)) {
        return err(
          makeError({
            class: 'validation',
            code: 'data.unknown_column',
            userMessage: 'Unknown column.',
            operatorDetail: `DbPort insert: unknown column ${k} for entity ${entity}`,
            retryable: false,
          }),
        );
      }
    }
    // Build column list ['tenant_id', ...Object.keys(row)] with tenant_id injected first param
    return withTenant(pool, tenantIdStr, async (sql) => {
      const cols = ['tenant_id', ...Object.keys(row)];
      const values: unknown[] = [tenantIdStr, ...Object.values(row)];
      const colList = cols.map((c) => `"${c}"`).join(', ');
      const placeholders = values.map((_, i) => `$${i + 1}`).join(', ');
      // entity validated via regex — safe to interpolate via sql.unsafe for identifier per spec
      const query = `INSERT INTO ${entity} (${colList}) VALUES (${placeholders}) RETURNING id`;
      try {
        const unsafe = (sql as unknown as { unsafe: (q: string, p: unknown[]) => Promise<Record<string, unknown>[]> }).unsafe;
        const rows = await unsafe(query, values);
        const idVal = (rows[0] as Record<string, unknown>)?.['id'];
        return ok({ id: String(idVal) });
      } catch (e) {
        return err(mapPgError(e));
      }
    });
  }

  async function select(
    entity: string,
    where: Record<string, unknown>,
    opts?: { limit?: number; offset?: number; orderBy?: string },
  ): Promise<Result<Record<string, unknown>[]>> {
    if (!entityMap.has(entity)) {
      return err(
        makeError({
          class: 'validation',
          code: 'data.unknown_entity',
          userMessage: 'Unknown entity.',
          operatorDetail: `DbPort: entity ${entity} not registered via registerEntities`,
          retryable: false,
        }),
      );
    }
    if (!entityNameRegex.test(entity)) {
      return err(
        makeError({
          class: 'validation',
          code: 'data.unknown_entity',
          userMessage: 'Unknown entity.',
          operatorDetail: `DbPort: entity ${entity} not registered via registerEntities`,
          retryable: false,
        }),
      );
    }
    const decl = entityMap.get(entity)!;
    const anonymousPublic = (where as Record<string, unknown>).__siteAnonymous === true;
    if (anonymousPublic && (decl as unknown as { publiclyReadable?: boolean }).publiclyReadable !== true) {
      return err(
        makeError({
          class: 'authorization',
          code: 'site.entity_not_public',
          userMessage: 'This content is not public.',
          operatorDetail: `DbPort select: entity ${entity} is not publiclyReadable`,
          retryable: false,
        }),
      );
    }
    const cleanWhere: Record<string, unknown> = { ...where };
    if ('__siteAnonymous' in cleanWhere) delete cleanWhere.__siteAnonymous;
    const allowedWhere = new Set([...decl.columns.map((c) => c.name), 'id', 'tenant_id', 'created_at', 'updated_at']);
    for (const k of Object.keys(cleanWhere)) {
      if (!allowedWhere.has(k)) {
        return err(
          makeError({
            class: 'validation',
            code: 'data.unknown_column',
            userMessage: 'Unknown column.',
            operatorDetail: `DbPort select: unknown column ${k} for entity ${entity}`,
            retryable: false,
          }),
        );
      }
    }
    // Validate opts before transaction (also re-checked inside)
    if (opts?.orderBy !== undefined) {
      if (!orderByRegex.test(opts.orderBy)) {
        return err(
          makeError({
            class: 'validation',
            code: 'data.invalid_order_by',
            userMessage: 'Invalid order by.',
            operatorDetail: `DbPort select: invalid orderBy ${opts.orderBy}`,
            retryable: false,
          }),
        );
      }
      const colPart = opts.orderBy.split(' ')[0]!.toLowerCase();
      if (!allowedWhere.has(colPart)) {
        return err(
          makeError({
            class: 'validation',
            code: 'data.invalid_order_by',
            userMessage: 'Invalid order by.',
            operatorDetail: `DbPort select: invalid orderBy column ${opts.orderBy}`,
            retryable: false,
          }),
        );
      }
    }
    const limitVal = opts?.limit ?? 100;
    if (opts?.limit !== undefined) {
      if (!Number.isInteger(opts.limit) || opts.limit < 1 || opts.limit > 1000) {
        return err(
          makeError({
            class: 'validation',
            code: 'data.invalid_limit',
            userMessage: 'Invalid limit.',
            operatorDetail: `DbPort select: invalid limit ${opts.limit}`,
            retryable: false,
          }),
        );
      }
    } else {
      if (!Number.isInteger(limitVal) || limitVal < 1 || limitVal > 1000) {
        return err(
          makeError({
            class: 'validation',
            code: 'data.invalid_limit',
            userMessage: 'Invalid limit.',
            operatorDetail: `DbPort select: invalid limit ${limitVal}`,
            retryable: false,
          }),
        );
      }
    }
    if (opts?.offset !== undefined) {
      if (!Number.isInteger(opts.offset) || opts.offset < 0) {
        return err(
          makeError({
            class: 'validation',
            code: 'data.invalid_offset',
            userMessage: 'Invalid offset.',
            operatorDetail: `DbPort select: invalid offset ${opts.offset}`,
            retryable: false,
          }),
        );
      }
    }
    return withTenant(pool, tenantIdStr, async (sql) => {
      // Re-validate orderBy inside transaction per Alg-04 shared pre-check pattern
      if (opts?.orderBy !== undefined) {
        if (!orderByRegex.test(opts.orderBy)) {
          return err(
            makeError({
              class: 'validation',
              code: 'data.invalid_order_by',
              userMessage: 'Invalid order by.',
              operatorDetail: `DbPort select: invalid orderBy ${opts.orderBy}`,
              retryable: false,
            }),
          );
        }
      }
      const whereKeys = Object.keys(cleanWhere);
      const values: unknown[] = [tenantIdStr];
      let query = `SELECT * FROM ${entity} WHERE tenant_id = $1`;
      let idx = 2;
      for (const k of whereKeys) {
        query += ` AND "${k}" = $${idx}`;
        values.push(cleanWhere[k]);
        idx++;
      }
      if (opts?.orderBy) {
        query += ` ORDER BY ${opts.orderBy}`;
      }
      query += ` LIMIT $${idx}`;
      values.push(limitVal);
      idx++;
      if (opts?.offset !== undefined) {
        query += ` OFFSET $${idx}`;
        values.push(opts.offset);
      }
      try {
        const unsafe = (sql as unknown as { unsafe: (q: string, p: unknown[]) => Promise<Record<string, unknown>[]> }).unsafe;
        const rows = await unsafe(query, values);
        return ok(toIsoRows(rows));
      } catch (e) {
        return err(mapPgError(e));
      }
    });
  }

  async function update(
    entity: string,
    where: Record<string, unknown>,
    patch: Record<string, unknown>,
  ): Promise<Result<{ updated: number }>> {
    if (!entityMap.has(entity)) {
      return err(
        makeError({
          class: 'validation',
          code: 'data.unknown_entity',
          userMessage: 'Unknown entity.',
          operatorDetail: `DbPort: entity ${entity} not registered via registerEntities`,
          retryable: false,
        }),
      );
    }
    if (!entityNameRegex.test(entity)) {
      return err(
        makeError({
          class: 'validation',
          code: 'data.unknown_entity',
          userMessage: 'Unknown entity.',
          operatorDetail: `DbPort: entity ${entity} not registered via registerEntities`,
          retryable: false,
        }),
      );
    }
    if ('tenant_id' in patch || 'id' in patch || 'created_at' in patch) {
      return err(
        makeError({
          class: 'validation',
          code: 'data.immutable_field',
          userMessage: 'Cannot update immutable field.',
          operatorDetail: `DbPort update: patch contains immutable field for ${entity}`,
          retryable: false,
        }),
      );
    }
    const decl = entityMap.get(entity)!;
    const allowedWhere = new Set([...decl.columns.map((c) => c.name), 'id', 'tenant_id', 'created_at', 'updated_at']);
    for (const k of Object.keys(where)) {
      if (!allowedWhere.has(k)) {
        return err(
          makeError({
            class: 'validation',
            code: 'data.unknown_column',
            userMessage: 'Unknown column.',
            operatorDetail: `DbPort update: unknown where column ${k} for entity ${entity}`,
            retryable: false,
          }),
        );
      }
    }
    const allowedPatch = new Set(decl.columns.map((c) => c.name));
    for (const k of Object.keys(patch)) {
      if (!allowedPatch.has(k)) {
        return err(
          makeError({
            class: 'validation',
            code: 'data.unknown_column',
            userMessage: 'Unknown column.',
            operatorDetail: `DbPort update: unknown patch column ${k} for entity ${entity}`,
            retryable: false,
          }),
        );
      }
    }
    if (Object.keys(patch).length === 0) {
      return err(
        makeError({
          class: 'validation',
          code: 'data.unknown_column',
          userMessage: 'Empty patch.',
          operatorDetail: `DbPort update: empty patch for ${entity}`,
          retryable: false,
        }),
      );
    }
    return withTenant(pool, tenantIdStr, async (sql) => {
      const patchKeys = Object.keys(patch);
      const whereKeys = Object.keys(where);
      // Build query: UPDATE <entity> SET col=$n[, updated_at=now()] WHERE tenant_id=$1 AND ...
      // tenant_id is $1, patch values $2..$N, where values after.
      //
      // `updated_at` is stamped only when the entity declares it. Stamping it
      // unconditionally meant any product that updated a table without that column got
      // Postgres 42703 — "column does not exist" — from a column it never wrote and never
      // declared, with nothing in the contract, the docs or `registerEntities` warning that
      // updatable entities carry a hidden required column.
      const stampsUpdatedAt = decl.columns.some((c) => c.name === 'updated_at') && !patchKeys.includes('updated_at');
      const adjustedSet = patchKeys.map((_, i) => `"${patchKeys[i]}" = $${i + 2}`);
      let query = `UPDATE ${entity} SET ${adjustedSet.join(', ')}${stampsUpdatedAt ? ', updated_at = now()' : ''} WHERE tenant_id = $1`;
      let pIdx = patchKeys.length + 2;
      for (const k of whereKeys) {
        query += ` AND "${k}" = $${pIdx}`;
        pIdx++;
      }
      const finalValues: unknown[] = [tenantIdStr, ...patchKeys.map((k) => patch[k]), ...whereKeys.map((k) => where[k])];
      try {
        const unsafe = (sql as unknown as { unsafe: (q: string, p: unknown[]) => Promise<Record<string, unknown>[] & { count: number }> }).unsafe;
        const result = await unsafe(query, finalValues);
        const count = (result as unknown as { count: number }).count ?? (result as unknown as unknown[]).length ?? 0;
        return ok({ updated: count });
      } catch (e) {
        return err(mapPgError(e));
      }
    });
  }

  async function del(
    entity: string,
    where: Record<string, unknown>,
  ): Promise<Result<{ deleted: number }>> {
    if (!entityMap.has(entity)) {
      return err(
        makeError({
          class: 'validation',
          code: 'data.unknown_entity',
          userMessage: 'Unknown entity.',
          operatorDetail: `DbPort: entity ${entity} not registered via registerEntities`,
          retryable: false,
        }),
      );
    }
    if (!entityNameRegex.test(entity)) {
      return err(
        makeError({
          class: 'validation',
          code: 'data.unknown_entity',
          userMessage: 'Unknown entity.',
          operatorDetail: `DbPort: entity ${entity} not registered via registerEntities`,
          retryable: false,
        }),
      );
    }
    const decl = entityMap.get(entity)!;
    const allowedWhere = new Set([...decl.columns.map((c) => c.name), 'id', 'tenant_id', 'created_at', 'updated_at']);
    for (const k of Object.keys(where)) {
      if (!allowedWhere.has(k)) {
        return err(
          makeError({
            class: 'validation',
            code: 'data.unknown_column',
            userMessage: 'Unknown column.',
            operatorDetail: `DbPort delete: unknown column ${k} for entity ${entity}`,
            retryable: false,
          }),
        );
      }
    }
    return withTenant(pool, tenantIdStr, async (sql) => {
      const whereKeys = Object.keys(where);
      const values: unknown[] = [tenantIdStr];
      let query = `DELETE FROM ${entity} WHERE tenant_id = $1`;
      let idx = 2;
      for (const k of whereKeys) {
        query += ` AND "${k}" = $${idx}`;
        values.push(where[k]);
        idx++;
      }
      try {
        const unsafe = (sql as unknown as { unsafe: (q: string, p: unknown[]) => Promise<Record<string, unknown>[] & { count: number }> }).unsafe;
        const result = await unsafe(query, values);
        const count = (result as unknown as { count: number }).count ?? (result as unknown as unknown[]).length ?? 0;
        return ok({ deleted: count });
      } catch (e) {
        return err(mapPgError(e));
      }
    });
  }

  return {
    insert,
    select,
    update,
    delete: del,
  };
}
