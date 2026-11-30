import type { Clock } from '@fp/kernel';
import type { Result } from '@fp/kernel';
import { ok, err, makeError } from '@fp/kernel';

export type StatusState = 'operational' | 'degraded' | 'down';

export interface StatusFeed {
  current(): Promise<Result<{ component: string; state: StatusState }[]>>;
  incidents(): Promise<Result<{ id: string; title: string; startedAt: string; resolvedAt?: string; updates: string[] }[]>>;
}

export const STATUS_COMPONENTS = ['web', 'api', 'worker', 'postgres', 'object_store', 'budget_store', 'ai'] as const;
export const PROBE_TIMEOUT_MS = 2000 as const;
export const INCIDENT_LIMIT = 100 as const;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('probe timeout')), ms)),
  ]);
}

function genIncId(clock: Clock): string {
  const t = clock.now().getTime().toString(36);
  const r = Math.random().toString(36).slice(2, 10);
  return `inc_${t}_${r}`;
}

export function createStatusFeed(
  clock: Clock,
  probes: {
    fetchWeb: () => Promise<number>;
    fetchApi: () => Promise<number>;
    queryPostgres: () => Promise<void>;
    checkObjectStore: () => Promise<void>;
    checkBudgetStore: () => Promise<void>;
    getProviderFailureRate: () => number;
    query: (sql: string, params: unknown[]) => Promise<unknown[]>;
  },
): StatusFeed {
  return {
    async current(): Promise<Result<{ component: string; state: StatusState }[]>> {
      const results: { component: string; state: StatusState }[] = [];
      for (const component of STATUS_COMPONENTS) {
        let state: StatusState = 'operational';
        try {
          switch (component) {
            case 'web': {
              const code = await withTimeout(probes.fetchWeb(), PROBE_TIMEOUT_MS);
              if (code === 200) state = 'operational';
              else if (code >= 500 && code < 600) state = 'degraded';
              else state = 'down';
              break;
            }
            case 'api': {
              const code = await withTimeout(probes.fetchApi(), PROBE_TIMEOUT_MS);
              if (code === 200) state = 'operational';
              else if (code >= 500 && code < 600) state = 'degraded';
              else state = 'down';
              break;
            }
            case 'worker': {
              const cutoff = new Date(clock.now().getTime() - 60000).toISOString();
              const rows = await withTimeout(
                probes.query("SELECT 1 FROM obs_spans WHERE kind='run' AND started_at > $1", [cutoff]),
                PROBE_TIMEOUT_MS,
              );
              state = rows && rows.length > 0 ? 'operational' : 'degraded';
              break;
            }
            case 'postgres': {
              await withTimeout(probes.queryPostgres(), PROBE_TIMEOUT_MS);
              state = 'operational';
              break;
            }
            case 'object_store': {
              await withTimeout(probes.checkObjectStore(), PROBE_TIMEOUT_MS);
              state = 'operational';
              break;
            }
            case 'budget_store': {
              await withTimeout(probes.checkBudgetStore(), PROBE_TIMEOUT_MS);
              state = 'operational';
              break;
            }
            case 'ai': {
              const rate = probes.getProviderFailureRate();
              if (rate > 0.2) state = 'down';
              else if (rate > 0.05) state = 'degraded';
              else state = 'operational';
              break;
            }
            default:
              state = 'operational';
          }
        } catch (e) {
          const msg = String(e);
          if (component === 'web' || component === 'api') {
            if (msg.includes('timeout')) state = 'degraded';
            else state = 'down';
          } else {
            state = 'down';
          }
        }
        results.push({ component, state });
        if (state === 'degraded' || state === 'down') {
          try {
            const id = genIncId(clock);
            const title = `${component} ${state}`;
            const startedAt = clock.now().toISOString();
            await probes.query(
              'INSERT INTO obs_incidents (id, title, component, state, started_at, updates_json) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING',
              [id, title, component, state, startedAt, JSON.stringify([])],
            );
          } catch {}
        }
      }
      return ok(results);
    },
    async incidents(): Promise<Result<{ id: string; title: string; startedAt: string; resolvedAt?: string; updates: string[] }[]>> {
      try {
        const rows = await probes.query(
          'SELECT id,title,started_at,resolved_at,updates_json FROM obs_incidents ORDER BY started_at DESC LIMIT 100',
          [],
        );
        const mapped = (rows as Record<string, unknown>[]).map((r) => {
          const id = String(r.id ?? r.ID ?? '');
          const title = String(r.title ?? '');
          const startedRaw = (r as Record<string, unknown>).started_at ?? (r as Record<string, unknown>).startedAt ?? (r as Record<string, unknown>).started_at;
          const resolvedRaw = (r as Record<string, unknown>).resolved_at ?? (r as Record<string, unknown>).resolvedAt ?? null;
          let startedAt: string;
          if (startedRaw instanceof Date) startedAt = (startedRaw as Date).toISOString();
          else startedAt = String(startedRaw ?? '');
          let resolvedAt: string | undefined;
          if (resolvedRaw != null) {
            if (resolvedRaw instanceof Date) resolvedAt = (resolvedRaw as Date).toISOString();
            else resolvedAt = String(resolvedRaw);
          }
          let updates: string[] = [];
          const uj = (r as Record<string, unknown>).updates_json ?? (r as Record<string, unknown>).updatesJson ?? (r as Record<string, unknown>).updates;
          if (Array.isArray(uj)) updates = uj as string[];
          else if (typeof uj === 'string') {
            try { const parsed = JSON.parse(uj); if (Array.isArray(parsed)) updates = parsed; } catch {}
          }
          const out: { id: string; title: string; startedAt: string; resolvedAt?: string; updates: string[] } = { id, title, startedAt, updates };
          if (resolvedAt) out.resolvedAt = resolvedAt;
          return out;
        });
        return ok(mapped);
      } catch (e) {
        return err(
          makeError({
            class: 'internal',
            code: 'observability.status_query_failed',
            userMessage: 'Internal error.',
            operatorDetail: String(e).slice(0, 500),
            retryable: false,
          }),
        );
      }
    },
  };
}
