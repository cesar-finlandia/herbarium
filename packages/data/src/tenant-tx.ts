// @fp/data tenant transactions - HOST-11 (DP-EXT-DATA)
import type { DataLayer } from './index.js';
import { getInternals } from './internals.js';

export interface TenantTx {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  nextSequence(counter: string): Promise<number>;
}

type UnsafeSql = { unsafe(text: string, params?: unknown[]): Promise<Record<string, unknown>[]> };
type BeginPool = { begin<R>(cb: (sql: UnsafeSql) => Promise<R>): Promise<R> };

const COUNTER_RE = /^[a-z][a-z0-9_.-]{0,63}$/;

export async function withTenantTransaction<T>(
  data: DataLayer,
  tenantId: string,
  fn: (tx: TenantTx) => Promise<T>,
): Promise<T> {
  if (typeof tenantId !== 'string' || tenantId.length < 3 || tenantId.length > 64) {
    throw new RangeError('data.invalid_tenant_id: tenantId must be 3..64 characters');
  }
  const { pool } = getInternals(data);
  return (pool as unknown as BeginPool).begin(async (sql) => {
    const roles = await sql.unsafe("SELECT 1 AS present FROM pg_roles WHERE rolname = 'app_runtime'");
    if (roles.length !== 1) {
      throw new Error('data.rls_role_missing: role app_runtime does not exist; run migrate("expand") first');
    }
    await sql.unsafe('SET LOCAL ROLE app_runtime');
    await sql.unsafe("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    const check = await sql.unsafe("SELECT current_setting('app.tenant_id', true) AS v");
    if (check[0]?.['v'] !== tenantId) {
      throw new Error('data.tenant_config_failed: app.tenant_id did not persist');
    }
    const tx: TenantTx = {
      async query<R = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<R[]> {
        return (await sql.unsafe(text, params)) as unknown as R[];
      },
      async nextSequence(counter: string): Promise<number> {
        if (typeof counter !== 'string' || !COUNTER_RE.test(counter)) {
          throw new RangeError(`data.invalid_counter: ${String(counter)}`);
        }
        const rows = await sql.unsafe(
          "INSERT INTO tenant_sequences (tenant_id, counter, value) VALUES (current_setting('app.tenant_id', true), $1, 1) " +
            'ON CONFLICT (tenant_id, counter) DO UPDATE SET value = tenant_sequences.value + 1 RETURNING value',
          [counter],
        );
        const n = Number(rows[0]?.['value']);
        if (!Number.isSafeInteger(n) || n < 1) {
          throw new Error('data.sequence_failed: counter returned a value that is not a positive safe integer');
        }
        return n;
      },
    };
    return fn(tx);
  });
}
