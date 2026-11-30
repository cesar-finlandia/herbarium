import type { CorrelationSet } from '@fp/kernel';
import type { ObsConfig } from './config.js';
import type { Clock } from '@fp/kernel';
import { redact } from '@fp/kernel';
import { ulidGenerator } from '@fp/kernel';

export type AnalyticsEventName =
  | 'listing_view'
  | 'signup'
  | 'activation'
  | 'subscription_started'
  | 'subscription_upgraded'
  | 'subscription_cancelled'
  | 'customization_requested'
  | 'customization_won'
  | 'run_started'
  | 'run_completed'
  | 'feedback_submitted'
  // The agent surface (`UIK-13`, `PGOV-AGENT-05`). Not part of the conversion funnel — it is
  // the audit answer to "what did the agent do, on whose behalf, and was it confirmed".
  | 'agent_tool_invoked';

export interface AnalyticsEvent {
  name: AnalyticsEventName;
  correlation: CorrelationSet;
  properties: Record<string, string | number | boolean>;
  occurredAt: string;
  sourceSurface: 'web' | 'api' | 'worker' | 'admin';
}

export interface Analytics {
  track(e: AnalyticsEvent): void;
}

export const FUNNEL_STAGES: AnalyticsEventName[] = [
  'listing_view',
  'signup',
  'activation',
  'subscription_started',
  'subscription_upgraded',
  'customization_requested',
  'customization_won',
];

export const ANALYTICS_PROPERTIES_MAX_BYTES = 4096 as const;

const ALLOWED_NAMES: ReadonlySet<string> = new Set<string>([
  'listing_view',
  'signup',
  'activation',
  'subscription_started',
  'subscription_upgraded',
  'subscription_cancelled',
  'customization_requested',
  'customization_won',
  'run_started',
  'run_completed',
  'feedback_submitted',
  'agent_tool_invoked',
]);

const ALLOWED_SURFACES: ReadonlySet<string> = new Set<string>(['web', 'api', 'worker', 'admin']);

const PROP_KEY_RE = /^[a-z_][a-z0-9_]{0,63}$/;

/**
 * `persist` is the durable half of DP-OBSERVABILITY Alg-06 step 7: an analytics event is
 * written to the in-memory ring *and* to `obs_analytics_events`, so that a conversion
 * recorded by one process is queryable by another (`OBS-07`, `CAT-09`). Apps that have no
 * data layer — unit tests, the offline stub — pass nothing and keep the ring-only
 * behaviour.
 */
export function createAnalytics(
  cfg: ObsConfig,
  _clock: Clock,
  store: { analytics: unknown[] },
  exporters: { exportAnalytics(row: unknown): void }[],
  persist?: (row: Record<string, unknown>) => void,
): Analytics {
  const funnelCounts = new Map<string, number>();
  return {
    track(e: AnalyticsEvent): void {
      try {
        // validate name in 13-set
        if (e === null || typeof e !== 'object') return;
        const name = (e as AnalyticsEvent).name;
        if (typeof name !== 'string' || !ALLOWED_NAMES.has(name)) return;
        // validate correlation traceId/releaseVersion
        const correlation = (e as AnalyticsEvent).correlation as unknown as Record<string, unknown>;
        if (correlation === null || typeof correlation !== 'object') return;
        const traceId = (correlation as Record<string, unknown>).traceId;
        const releaseVersion = (correlation as Record<string, unknown>).releaseVersion;
        if (typeof traceId !== 'string' || traceId.length === 0) return;
        if (typeof releaseVersion !== 'string' || releaseVersion.length === 0) return;
        // validate sourceSurface
        const sourceSurface = (e as AnalyticsEvent).sourceSurface;
        if (typeof sourceSurface !== 'string' || !ALLOWED_SURFACES.has(sourceSurface)) return;
        // validate properties keys regex and values string|number|boolean
        const properties = (e as AnalyticsEvent).properties as unknown;
        if (properties === null || typeof properties !== 'object' || Array.isArray(properties)) return;
        const propsRecord = properties as Record<string, unknown>;
        for (const [k, v] of Object.entries(propsRecord)) {
          if (!PROP_KEY_RE.test(k)) return;
          if (typeof v !== 'string' && typeof v !== 'number' && typeof v !== 'boolean') return;
        }
        // validate occurredAt present string
        const occurredAt = (e as AnalyticsEvent).occurredAt;
        if (typeof occurredAt !== 'string' || occurredAt.length === 0) return;
        // redact properties via redact
        let redactedProps: Record<string, string | number | boolean> = propsRecord as Record<string, string | number | boolean>;
        try {
          const res = redact(propsRecord, cfg.redactionPolicy);
          if (res.output !== null && typeof res.output === 'object' && !Array.isArray(res.output)) {
            redactedProps = res.output as Record<string, string | number | boolean>;
          }
        } catch {
          // keep original on redact failure
        }
        // build row matching obs_analytics_events columns
        let eventId: string;
        try {
          eventId = ulidGenerator.next('anl');
        } catch {
          eventId = 'anl_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
        }
        const corrAny = correlation as Record<string, unknown>;
        const row: Record<string, unknown> = {
          event_id: eventId,
          name,
          trace_id: String(traceId),
          tenant_id: corrAny.tenantId != null ? String(corrAny.tenantId) : null,
          product_id: corrAny.productId != null ? String(corrAny.productId) : null,
          principal_id: corrAny.principalId != null ? String(corrAny.principalId) : null,
          release_version: String(releaseVersion),
          properties_json: redactedProps,
          occurred_at: String(occurredAt),
          source_surface: String(sourceSurface),
        };
        try {
          store.analytics.push(row);
        } catch {}
        if (persist !== undefined) {
          try {
            persist(row);
          } catch {}
        }
        for (const ex of exporters) {
          try {
            ex.exportAnalytics(row);
          } catch {}
        }
        // update in-memory funnel Map
        try {
          const prev = funnelCounts.get(name) ?? 0;
          funnelCounts.set(name, prev + 1);
        } catch {}
      } catch {}
    },
  };
}

export function funnelConversion(counts: Record<AnalyticsEventName, number>): Record<string, number> {
  try {
    const result: Record<string, number> = {};
    for (let i = 0; i < FUNNEL_STAGES.length - 1; i++) {
      const prev = FUNNEL_STAGES[i] as AnalyticsEventName;
      const next = FUNNEL_STAGES[i + 1] as AnalyticsEventName;
      const prevCount = (counts as Record<string, number>)[prev] ?? 0;
      const nextCount = (counts as Record<string, number>)[next] ?? 0;
      const rate = prevCount === 0 ? 0 : nextCount / prevCount;
      result[`${prev}->${next}`] = rate;
    }
    return result;
  } catch {
    return {};
  }
}
