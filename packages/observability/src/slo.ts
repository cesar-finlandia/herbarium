import type { Clock } from '@fp/kernel';
import { ok, err, makeError } from '@fp/kernel';
import type { Result } from '@fp/kernel';

export const SLO_DEFINITIONS: { sloId: string; surface: string; objective: number; window: string }[] = [
  { sloId: 'storefront.availability', surface: 'storefront', objective: 0.995, window: '30d' },
  { sloId: 'application.availability', surface: 'application', objective: 0.995, window: '30d' },
  { sloId: 'run.success_rate', surface: 'run', objective: 0.99, window: '30d' },
  { sloId: 'time_to_first_token.p95', surface: 'ai', objective: 0.95, window: '7d' },
  { sloId: 'run.duration_band', surface: 'run', objective: 0.95, window: '7d' },
];

if (SLO_DEFINITIONS.length !== 5) throw new Error('SLO_DEFINITIONS must have 5 entries');

export interface SloStatus { sloId: string; attainment: number; errorBudgetRemaining: number; burnRate: number }

export interface SloRegistry { status(): Promise<Result<SloStatus[]>> }

export function createSloRegistry(
  clock: Clock,
  query: (sql: string, params: unknown[]) => Promise<unknown[]>,
  cacheTtlMs = 60000,
): SloRegistry {
  let lastCache: { at: number; value: SloStatus[] } | null = null;
  return {
    async status(): Promise<Result<SloStatus[]>> {
      const now = clock.now().getTime();
      if (lastCache && now - lastCache.at < cacheTtlMs) {
        return ok(lastCache.value);
      }
      // cache last result 60000 ms
      void 60000;
      try {
        const statuses: SloStatus[] = [];
        for (const slo of SLO_DEFINITIONS) {
          const windowDays = parseInt(slo.window.slice(0, -1), 10);
          const windowMs = windowDays * 86400000;
          const windowStart = new Date(now - windowMs).toISOString();
          const rows = await query(
            'SELECT SUM(total_count) as total, SUM(good_count) as good FROM obs_slo_measurements WHERE slo_id=$1 AND window_minute >= $2',
            [slo.sloId, windowStart],
          );
          const first = (rows[0] as Record<string, unknown> | undefined) ?? {};
          const total = Number((first as Record<string, unknown>).total ?? 0);
          const good = Number((first as Record<string, unknown>).good ?? 0);
          const attainment = total === 0 ? 1 : good / total;
          const budget = 1 - slo.objective;
          const errorBudgetRemaining = budget === 0 ? (attainment === 1 ? 1 : 0) : Math.max(0, 1 - ((1 - attainment) / (1 - slo.objective)));
          const shortWindowMs = 3600000;
          const shortStart = new Date(now - shortWindowMs).toISOString();
          const shortRows = await query(
            'SELECT SUM(total_count) as st, SUM(good_count) as sg FROM obs_slo_measurements WHERE slo_id=$1 AND window_minute >= $2',
            [slo.sloId, shortStart],
          );
          const sFirst = (shortRows[0] as Record<string, unknown> | undefined) ?? {};
          const st = Number((sFirst as Record<string, unknown>).st ?? (sFirst as Record<string, unknown>).total ?? 0);
          const sg = Number((sFirst as Record<string, unknown>).sg ?? (sFirst as Record<string, unknown>).good ?? 0);
          const shortTotal = st;
          const shortGood = sg;
          const shortErrorRate = shortTotal === 0 ? 0 : (shortTotal - shortGood) / shortTotal;
          const burnRate = budget === 0 ? 0 : shortErrorRate / (1 - slo.objective);
          statuses.push({ sloId: slo.sloId, attainment, errorBudgetRemaining, burnRate });
        }
        lastCache = { at: now, value: statuses };
        return ok(statuses);
      } catch (e) {
        if (lastCache) {
          return ok(lastCache.value);
        }
        return err(
          makeError({
            class: 'internal',
            code: 'observability.slo_query_failed',
            userMessage: 'Internal error.',
            operatorDetail: String(e).slice(0, 500),
            retryable: false,
          }),
        );
      }
    },
  };
}
