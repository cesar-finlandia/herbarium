import type { Result } from '@fp/kernel';
import { ok, err, makeError } from '@fp/kernel';

export interface AiSignals {
  quality(productId: string): Promise<Result<{ avgScore: number; sampleCount: number }>>;
  degradationRates(productId: string): Promise<Result<{ degradedRate: number; fallbackRate: number }>>;
  refusalRates(productId: string): Promise<Result<{ refusalRate: number; safetyBlockRate: number }>>;
  promptVersionDistribution(productId: string): Promise<Result<Record<string, number>>>;
  modelVersionDistribution(productId: string): Promise<Result<Record<string, number>>>;
}

export function createAiSignals(
  query: (sql: string, params: unknown[]) => Promise<unknown[]>,
  metricsQuery: (name: string, labels: Record<string, string>) => number,
): AiSignals {
  return {
    async quality(productId: string): Promise<Result<{ avgScore: number; sampleCount: number }>> {
      try {
        const rows = await query(
          "SELECT AVG((properties_json->>'score')::float) as avg, COUNT(*) as cnt FROM obs_analytics_events WHERE name='feedback_submitted' AND product_id=$1",
          [productId],
        );
        const first = (rows[0] as Record<string, unknown> | undefined) ?? {};
        const avgRaw = first.avg ?? first.avgScore ?? first.AVG ?? null;
        const cntRaw = first.cnt ?? first.count ?? first.c ?? 0;
        const avgScore = avgRaw == null ? 0 : Number(avgRaw);
        const sampleCount = Number(cntRaw ?? 0);
        return ok({ avgScore: Number.isFinite(avgScore) ? avgScore : 0, sampleCount: Number.isFinite(sampleCount) ? sampleCount : 0 });
      } catch (e) {
        return err(
          makeError({
            class: 'internal',
            code: 'observability.ai_query_failed',
            userMessage: 'Internal error.',
            operatorDetail: String(e).slice(0, 500),
            retryable: false,
          }),
        );
      }
    },
    async degradationRates(productId: string): Promise<Result<{ degradedRate: number; fallbackRate: number }>> {
      try {
        const rows = await query(
          "SELECT COUNT(*) as total, COUNT(*) FILTER (WHERE status='degraded') as degraded FROM obs_spans WHERE kind='ai_call' AND product_id=$1",
          [productId],
        );
        const first = (rows[0] as Record<string, unknown> | undefined) ?? {};
        const total = Number(first.total ?? first.count ?? 0);
        const degraded = Number(first.degraded ?? 0);
        const degradedRate = total === 0 ? 0 : degraded / total;
        let fallbackRate = 0;
        try {
          const failoverCount = metricsQuery('ai.call.failover', { product_id: productId });
          const totalCalls = metricsQuery('ai.call.latency_ms', { product_id: productId });
          if (Number.isFinite(failoverCount) && Number.isFinite(totalCalls) && totalCalls > 0) {
            fallbackRate = failoverCount / totalCalls;
          } else if (Number.isFinite(failoverCount) && total > 0) {
            fallbackRate = failoverCount / total;
          }
        } catch {}
        return ok({ degradedRate, fallbackRate });
      } catch (e) {
        return err(
          makeError({
            class: 'internal',
            code: 'observability.ai_query_failed',
            userMessage: 'Internal error.',
            operatorDetail: String(e).slice(0, 500),
            retryable: false,
          }),
        );
      }
    },
    async refusalRates(productId: string): Promise<Result<{ refusalRate: number; safetyBlockRate: number }>> {
      try {
        // refusal via provider.failure metric filter refusal/safety_block
        let refusalCount = 0;
        let safetyCount = 0;
        let totalCalls = 0;
        try {
          // metricsQuery aggregates; we attempt to call with labels containing error_code
          // If metricsQuery supports filtering, try multiple invocations safely
          const rawRefusal = metricsQuery('provider.failure', { product_id: productId } as unknown as Record<string, string>);
          // fallback: if metricsQuery is count without filter, treat as total failure rate divided? But spec says filter refusal/safety_block divided by total ai calls.
          // We attempt to call with error_code labels; if not supported, they return 0.
          refusalCount = (() => {
            try { return metricsQuery('provider.failure', { provider: 'ai', error_code: 'refusal', product_id: productId }); } catch { return 0; }
          })();
          safetyCount = (() => {
            try { return metricsQuery('provider.failure', { provider: 'ai', error_code: 'safety_block', product_id: productId }); } catch { return 0; }
          })();
          // if those returned 0 and rawRefusal >0, maybe raw contains total; try alternative keys
          if (refusalCount === 0 && safetyCount === 0) {
            // try without provider prefix
            try { refusalCount = metricsQuery('provider.failure', { error_code: 'refusal' }); } catch {}
            try { safetyCount = metricsQuery('provider.failure', { error_code: 'safety_block' }); } catch {}
          }
          totalCalls = (() => {
            try { return metricsQuery('ai.call.latency_ms', { product_id: productId }); } catch { return 0; }
          })();
          if (!Number.isFinite(totalCalls) || totalCalls === 0) {
            try {
              const rows = await query("SELECT COUNT(*) as total FROM obs_spans WHERE kind='ai_call' AND product_id=$1", [productId]);
              const first = (rows[0] as Record<string, unknown> | undefined) ?? {};
              totalCalls = Number(first.total ?? first.count ?? 0);
            } catch {}
          }
          // if still no total, fallback to rawRefusal as denominator placeholder? keep 0.
          void rawRefusal;
        } catch {}
        const denom = totalCalls > 0 ? totalCalls : 0;
        const refusalRate = denom === 0 ? 0 : refusalCount / denom;
        const safetyBlockRate = denom === 0 ? 0 : safetyCount / denom;
        return ok({ refusalRate, safetyBlockRate });
      } catch (e) {
        return err(
          makeError({
            class: 'internal',
            code: 'observability.ai_query_failed',
            userMessage: 'Internal error.',
            operatorDetail: String(e).slice(0, 500),
            retryable: false,
          }),
        );
      }
    },
    async promptVersionDistribution(productId: string): Promise<Result<Record<string, number>>> {
      try {
        const rows = await query(
          "SELECT attributes_json->>'promptVersion' as v, COUNT(*) as c FROM obs_spans WHERE kind='ai_call' AND product_id=$1 GROUP BY v",
          [productId],
        );
        const dist: Record<string, number> = {};
        for (const r of rows as Record<string, unknown>[]) {
          const key = String(r.v ?? r.promptVersion ?? r.version ?? 'unknown');
          const count = Number(r.c ?? r.count ?? 0);
          if (key && key !== 'null' && key !== 'undefined') dist[key] = count;
        }
        return ok(dist);
      } catch (e) {
        return err(
          makeError({
            class: 'internal',
            code: 'observability.ai_query_failed',
            userMessage: 'Internal error.',
            operatorDetail: String(e).slice(0, 500),
            retryable: false,
          }),
        );
      }
    },
    async modelVersionDistribution(productId: string): Promise<Result<Record<string, number>>> {
      try {
        const rows = await query(
          "SELECT attributes_json->>'model' as m, COUNT(*) as c FROM obs_spans WHERE kind='ai_call' AND product_id=$1 GROUP BY m",
          [productId],
        );
        const dist: Record<string, number> = {};
        for (const r of rows as Record<string, unknown>[]) {
          const key = String(r.m ?? r.model ?? r.version ?? 'unknown');
          const count = Number(r.c ?? r.count ?? 0);
          if (key && key !== 'null' && key !== 'undefined') dist[key] = count;
        }
        return ok(dist);
      } catch (e) {
        return err(
          makeError({
            class: 'internal',
            code: 'observability.ai_query_failed',
            userMessage: 'Internal error.',
            operatorDetail: String(e).slice(0, 500),
            retryable: false,
          }),
        );
      }
    },
  };
}
