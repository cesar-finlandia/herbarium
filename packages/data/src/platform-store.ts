// @fp/data platform-store — platform-owned store (never touches tenant tables)
import postgres from 'postgres';
import type { Result } from '@fp/kernel';
import { ok, err, makeError } from '@fp/kernel';

export interface PlatformStore { query<T>(sql: string, params: unknown[]): Promise<Result<T[]>>; tx<T>(fn: (t: PlatformStore) => Promise<Result<T>>): Promise<Result<T>> }

function mapPgError(e: unknown): import('@fp/kernel').PlatformError {
  const code = (e as { code?: string })?.code;
  const message = (e as { message?: string })?.message ?? String(e);
  if (code === '23505') {
    return makeError({ class: 'conflict', code: 'data.conflict', userMessage: 'Record already exists.', operatorDetail: `postgres 23505: ${message}`, retryable: false, cause: e });
  }
  if (code === '23503') {
    return makeError({ class: 'validation', code: 'data.foreign_key', userMessage: 'Invalid reference.', operatorDetail: `postgres 23503: ${message}`, retryable: false, cause: e });
  }
  return makeError({ class: 'internal', code: 'data.query_failed', userMessage: 'Internal error.', operatorDetail: `postgres query failed: ${message}`, retryable: false, cause: e });
}

export function createPlatformStore(pool: ReturnType<typeof postgres>, knownTenantTables: string[] = []): PlatformStore {
  const guardCheck = (sql: string): Result<void> | null => {
    const lower = sql.toLowerCase();
    for (const tbl of knownTenantTables) {
      if (lower.includes(tbl.toLowerCase())) {
        return err(makeError({ class: 'validation', code: 'data.platform_store_tenant_table', userMessage: 'Platform store cannot access tenant table.', operatorDetail: `PlatformStore.query blocked tenant table: ${tbl}`, retryable: false }));
      }
    }
    return null;
  };

  const query = async <T>(sql: string, params: unknown[]): Promise<Result<T[]>> => {
    const blocked = guardCheck(sql);
    if (blocked) return blocked as unknown as Result<T[]>;
    try {
      const rows = await (pool as unknown as { unsafe: (s: string, p: unknown[]) => Promise<T[]> }).unsafe(sql, params);
      return ok(rows as T[]);
    } catch (e) {
      return err(mapPgError(e));
    }
  };

  const tx = async <T>(fn: (t: PlatformStore) => Promise<Result<T>>): Promise<Result<T>> => {
    try {
      const result = await (pool as unknown as { begin: (cb: (sql: ReturnType<typeof postgres>) => Promise<Result<T>>) => Promise<Result<T>> }).begin(async (txSql) => {
        const child: PlatformStore = {
          query: async <U>(sql: string, params: unknown[]): Promise<Result<U[]>> => {
            const blocked = guardCheck(sql);
            if (blocked) return blocked as unknown as Result<U[]>;
            try {
              const rows = await (txSql as unknown as { unsafe: (s: string, p: unknown[]) => Promise<U[]> }).unsafe(sql, params);
              return ok(rows as U[]);
            } catch (e) {
              return err(mapPgError(e));
            }
          },
          tx: async <U>(innerFn: (t: PlatformStore) => Promise<Result<U>>): Promise<Result<U>> => {
            return innerFn(child) as unknown as Promise<Result<U>>;
          },
        };
        try {
          const inner = await fn(child);
          if (inner.status === 'error') {
            throw { __platformStoreError: inner };
          }
          return inner;
        } catch (e) {
          if (e && typeof e === 'object' && '__platformStoreError' in (e as Record<string, unknown>)) {
            throw e;
          }
          throw { __platformStoreThrown: e };
        }
      });
      return result;
    } catch (e) {
      if (e && typeof e === 'object' && '__platformStoreError' in (e as Record<string, unknown>)) {
        return (e as { __platformStoreError: Result<T> }).__platformStoreError;
      }
      if (e && typeof e === 'object' && '__platformStoreThrown' in (e as Record<string, unknown>)) {
        const thrown = (e as { __platformStoreThrown: unknown }).__platformStoreThrown;
        return err(makeError({ class: 'internal', code: 'data.transaction_failed', userMessage: 'Internal error.', operatorDetail: String((thrown as { message?: string })?.message ?? String(thrown)), retryable: false, cause: thrown }));
      }
      return err(mapPgError(e));
    }
  };

  return { query, tx };
}
