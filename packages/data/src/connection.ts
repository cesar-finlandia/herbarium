// @fp/data connection — pool and tenant-scoped transaction helper
import postgres from "postgres";
import { err, makeError } from "@fp/kernel";
import type { Result } from "@fp/kernel";

export const ISOLATION_CHECK_QUERY = "SELECT current_setting('app.tenant_id', true) as tenant";

/**
 * Pool sizing. Defaults preserve the long-lived Node behaviour. Edge
 * compositions (LD-21) sit behind a pooled connector such as Hyperdrive,
 * which pools centrally across isolates: they pass `{ max: 1 }` and the
 * connector's own connection string, and never hold twenty connections per
 * isolate against the database.
 */
export interface PoolOptions {
  max?: number;
  /** Seconds a connection may idle. Defaults to 30. */
  idleTimeout?: number;
  /** Seconds to wait for a connection. Defaults to 10. */
  connectTimeout?: number;
  /** Seconds a connection may live. Defaults to 600. */
  maxLifetime?: number;
}

export function createPool(databaseUrl: string, opts: PoolOptions = {}): ReturnType<typeof postgres> {
  return postgres(databaseUrl, {
    max: opts.max ?? 20,
    idle_timeout: opts.idleTimeout ?? 30,
    connect_timeout: opts.connectTimeout ?? 10,
    max_lifetime: opts.maxLifetime ?? 600,
  });
}

function mapPgError(e: unknown): import("@fp/kernel").PlatformError {
  const code = (e as { code?: string })?.code;
  const message = (e as { message?: string })?.message ?? String(e);
  if (code === "23505") {
    return makeError({
      class: "conflict",
      code: "data.conflict",
      userMessage: "Record already exists.",
      operatorDetail: `postgres 23505: ${message}`,
      retryable: false,
      cause: e,
    });
  }
  if (code === "23503") {
    return makeError({
      class: "validation",
      code: "data.foreign_key",
      userMessage: "Invalid reference.",
      operatorDetail: `postgres 23503: ${message}`,
      retryable: false,
      cause: e,
    });
  }
  const errCode = (e as { code?: string })?.code ?? "";
  const errMsg = message;
  if (errCode === "ECONNREFUSED" || errMsg.includes("ECONNREFUSED")) {
    return makeError({
      class: "upstream_unavailable",
      code: "data.db_unavailable",
      userMessage: "Service temporarily unavailable.",
      operatorDetail: `postgres ECONNREFUSED: ${message}`,
      retryable: true,
      cause: e,
    });
  }
  return makeError({
    class: "internal",
    code: "data.query_failed",
    userMessage: "Internal error.",
    operatorDetail: `postgres query failed: ${message}`,
    retryable: false,
    cause: e,
  });
}

export async function withTenant<T>(
  pool: ReturnType<typeof postgres>,
  tenantId: string,
  fn: (sql: ReturnType<typeof postgres>) => Promise<Result<T>>,
): Promise<Result<T>> {
  if (typeof tenantId !== "string" || tenantId.length < 3 || tenantId.length > 64) {
    return err(
      makeError({
        class: "validation",
        code: "data.invalid_tenant_id",
        userMessage: "Invalid tenant.",
        operatorDetail: `withTenant: tenantId must be 3..64 chars got length ${tenantId?.length ?? 0}`,
        retryable: false,
      }),
    );
  }
  try {
    const result = await (pool as unknown as { begin: (cb: (sql: ReturnType<typeof postgres>) => Promise<Result<T>>) => Promise<Result<T>> }).begin(
      async (sql) => {
        // DAT-01: tenant work runs as the non-privileged runtime role so the
        // database itself enforces tenant_isolation below the query call site.
        // The pool connects as the bootstrap superuser (which bypasses RLS); the
        // platform/operator path (PlatformStore) stays on that role with its
        // authorize() checks, while every withTenant transaction drops to
        // app_runtime first. If the role does not exist yet (pre-008 database),
        // fall back to the legacy superuser-scoped path rather than failing.
        try {
          await sql.unsafe('SET LOCAL ROLE app_runtime');
        } catch {
          // pre-008: role absent; tenant scoping still applies via the
          // application-level WHERE tenant_id predicate in every DbPort query.
        }
        await sql`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
        const check = (await sql`SELECT current_setting('app.tenant_id', true) as v`) as unknown as { v: string | null }[];
        if (!check[0] || check[0].v !== tenantId) {
          return err(
            makeError({
              class: "internal",
              code: "data.tenant_config_failed",
              userMessage: "Internal error.",
              operatorDetail: `set_config did not persist: expected ${tenantId} got ${String(check[0]?.v)}`,
              retryable: false,
            }),
          );
        }
        try {
          const inner = await fn(sql);
          return inner;
        } catch (e) {
          return err(mapPgError(e));
        }
      },
    );
    return result;
  } catch (e) {
    return err(mapPgError(e));
  }
}
