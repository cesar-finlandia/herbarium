import type { Clock } from '@fp/kernel';
import type { Result } from '@fp/kernel';
import type { TenantId, RunId } from '@fp/kernel';
import type { UsageFact, UsageDimension } from '@fp/kernel';
import { ok, err, makeError } from '@fp/kernel';

export const CENTS_TO_MICROS = 10000 as const;

// Usage facts retained 2555 days not swept (7 years)

export interface Economics {
  costPerRun(runId: RunId): Promise<Result<number>>;
  costPerTenant(tenantId: TenantId, period: string): Promise<Result<number>>;
  marginPerTenant(tenantId: TenantId, period: string): Promise<Result<{ revenueMicros: number; costMicros: number; marginMicros: number }>>;
}

const ALLOWED_DIMENSIONS: ReadonlySet<UsageDimension> = new Set<UsageDimension>([
  'model_input_tokens',
  'model_output_tokens',
  'run',
  'tool_call',
  'storage_byte_day',
  'seat',
]);

export function nextMonthStart(period: string): string {
  const [yStr, mStr] = period.split('-');
  let y = Number(yStr);
  let m = Number(mStr);
  m += 1;
  if (m > 12) {
    m = 1;
    y += 1;
  }
  const mm = String(m).padStart(2, '0');
  return `${y}-${mm}-01T00:00:00.000Z`;
}

function extractSum(rows: unknown[]): number {
  if (!rows || rows.length === 0) return 0;
  const first = rows[0] as Record<string, unknown>;
  const candidates = ['sum', 'total', 'coalesce', 'SUM', 'total_cost_micros'];
  for (const k of candidates) {
    if (k in first && first[k] != null) return Number(first[k] as number);
  }
  const vals = Object.values(first);
  if (vals.length > 0 && typeof vals[0] === 'number') return Number(vals[0]);
  if (vals.length > 0 && typeof vals[0] === 'bigint') return Number(vals[0]);
  // string numeric
  if (vals.length > 0 && typeof vals[0] === 'string') return Number(vals[0]);
  return 0;
}

export function createEconomics(
  clock: Clock,
  query: (sql: string, params: unknown[]) => Promise<unknown[]>,
  store: { usageFacts: UsageFact[] },
  exporters: { exportUsage(row: unknown): void }[],
  revenueResolver?: (tenantId: TenantId, period: string) => Promise<number>,
): Economics & { recordUsage(f: UsageFact): void } {
  async function costPerRun(runId: RunId): Promise<Result<number>> {
    try {
      const rows = await query('SELECT COALESCE(SUM(total_cost_micros),0) as sum FROM obs_usage_facts WHERE run_id=$1', [runId as unknown as string]);
      const sum = extractSum(rows as unknown[]);
      return ok(sum);
    } catch (e) {
      return err(
        makeError({
          class: 'internal',
          code: 'observability.economics_query_failed',
          userMessage: 'Internal error.',
          operatorDetail: String(e).slice(0, 500),
          retryable: false,
        }),
      );
    }
  }

  async function costPerTenant(tenantId: TenantId, period: string): Promise<Result<number>> {
    if (!/^\d{4}-\d{2}$/.test(period)) {
      return err(
        makeError({
          class: 'validation',
          code: 'observability.invalid_period',
          userMessage: 'Invalid period.',
          operatorDetail: `period must be YYYY-MM got ${period}`,
          retryable: false,
        }),
      );
    }
    const start = period + '-01T00:00:00.000Z';
    const end = nextMonthStart(period);
    try {
      const rows = await query('SELECT COALESCE(SUM(total_cost_micros),0) as sum FROM obs_usage_facts WHERE tenant_id=$1 AND occurred_at >= $2 AND occurred_at < $3', [
        tenantId as unknown as string,
        start,
        end,
      ]);
      const sum = extractSum(rows as unknown[]);
      return ok(sum);
    } catch (e) {
      return err(
        makeError({
          class: 'internal',
          code: 'observability.economics_query_failed',
          userMessage: 'Internal error.',
          operatorDetail: String(e).slice(0, 500),
          retryable: false,
        }),
      );
    }
  }

  async function marginPerTenant(
    tenantId: TenantId,
    period: string,
  ): Promise<Result<{ revenueMicros: number; costMicros: number; marginMicros: number }>> {
    const costRes = await costPerTenant(tenantId, period);
    if (costRes.status === 'error') return costRes as unknown as Result<{ revenueMicros: number; costMicros: number; marginMicros: number }>;
    // degraded not expected for economics, treat as error?
    if ((costRes as { status: string }).status !== 'ok') {
      // if degraded, unwrap value
      const v = (costRes as { value: number }).value ?? 0;
      // continue
      let revenueMicros = 0;
      try {
        revenueMicros = revenueResolver ? await revenueResolver(tenantId, period) : 0;
      } catch {}
      const marginMicros = revenueMicros - v;
      return ok({ revenueMicros, costMicros: v, marginMicros });
    }
    const costMicros = (costRes as { status: 'ok'; value: number }).value;
    let revenueMicros = 0;
    try {
      revenueMicros = revenueResolver ? await revenueResolver(tenantId, period) : 0;
    } catch (e) {
      return err(
        makeError({
          class: 'internal',
          code: 'observability.economics_query_failed',
          userMessage: 'Internal error.',
          operatorDetail: String(e).slice(0, 500),
          retryable: false,
        }),
      );
    }
    const marginMicros = revenueMicros - costMicros;
    // negative margin check: trigger incident row if margin <0 (for query-based checks too, but we also do in recordUsage)
    if (marginMicros < 0) {
      try {
        const incidentId = `inc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
        await query(
          'INSERT INTO obs_incidents (id, title, component, state, started_at, updates_json) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING',
          [incidentId, `Negative margin for tenant ${String(tenantId)} period ${period}`, 'billing', 'degraded', clock.now().toISOString(), JSON.stringify([])],
        );
      } catch {}
    }
    return ok({ revenueMicros, costMicros, marginMicros });
  }

  function recordUsage(f: UsageFact): void {
    try {
      // validation
      if (!f || typeof f !== 'object') return;
      const fact = f as UsageFact;
      if (typeof fact.factId !== 'string' || fact.factId.length === 0) return;
      if (typeof fact.tenantId !== 'string' || (fact.tenantId as string).length === 0) return;
      if (typeof fact.productId !== 'string' || (fact.productId as string).length === 0) return;
      if (typeof fact.capabilityId !== 'string' || (fact.capabilityId as string).length === 0) return;
      if (!ALLOWED_DIMENSIONS.has(fact.dimension as UsageDimension)) return;
      if (typeof fact.quantity !== 'number' || !Number.isFinite(fact.quantity) || fact.quantity < 0) return;
      if (typeof fact.unitCostMicros !== 'number' || !Number.isFinite(fact.unitCostMicros) || fact.unitCostMicros < 0) return;
      if (typeof fact.totalCostMicros !== 'number' || !Number.isFinite(fact.totalCostMicros)) return;
      // correct totalCostMicros if mismatch
      const expected = Math.round(fact.quantity * fact.unitCostMicros);
      let toStore: UsageFact = fact;
      if (fact.totalCostMicros !== expected) {
        try {
          // log warn via console
          console.warn(`economics recordUsage corrected totalCostMicros from ${fact.totalCostMicros} to ${expected} for fact ${fact.factId}`);
        } catch {}
        toStore = { ...fact, totalCostMicros: expected };
      }
      // idempotency check: if already in store, ignore
      try {
        if (store.usageFacts.some((x) => x.factId === toStore.factId)) {
          return;
        }
      } catch {}
      // try-catch isolation for DB insert
      try {
        // push to in-memory store synchronously
        store.usageFacts.push(toStore);
      } catch {}
      // DB insert fire-and-forget? For test sync we need to handle but not await in this sync void.
      // Use query async without blocking caller, but for deterministic tests we attempt to fire query (if query returns promise, we catch)
      try {
        void query(
          'INSERT INTO obs_usage_facts (fact_id, tenant_id, product_id, capability_id, run_id, step_id, dimension, quantity, unit_cost_micros, total_cost_micros, occurred_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (fact_id) DO NOTHING',
          [
            toStore.factId,
            toStore.tenantId as unknown as string,
            toStore.productId as unknown as string,
            toStore.capabilityId as unknown as string,
            (toStore.runId as unknown as string) ?? null,
            (toStore.stepId as unknown as string) ?? null,
            toStore.dimension,
            toStore.quantity,
            toStore.unitCostMicros,
            toStore.totalCostMicros,
            toStore.occurredAt,
          ],
        ).catch(() => {});
      } catch {}
      // exporter try-catch
      for (const ex of exporters) {
        try {
          ex.exportUsage(toStore);
        } catch {}
      }
      // negative margin check via period slice f.occurredAt.slice(0,7) and marginPerTenant triggering incident row
      try {
        const period = typeof toStore.occurredAt === 'string' ? toStore.occurredAt.slice(0, 7) : '';
        if (/^\d{4}-\d{2}$/.test(period)) {
          void marginPerTenant(toStore.tenantId as TenantId, period).catch(() => {});
        }
      } catch {}
    } catch {}
  }

  return {
    costPerRun,
    costPerTenant,
    marginPerTenant,
    recordUsage,
  };
}
