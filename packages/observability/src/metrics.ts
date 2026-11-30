// MetricName is closed; adding a name requires amending §2.4.6 and REQUIRED_LABELS
import type { ObsConfig } from './config.js';
import type { Clock } from '@fp/kernel';
import { ulidGenerator } from '@fp/kernel';
import { metrics as otelMetrics } from '@opentelemetry/api';

export type MetricName =
  | 'run.started'
  | 'run.completed'
  | 'run.failed'
  | 'run.duration_ms'
  | 'step.duration_ms'
  | 'ai.call.latency_ms'
  | 'ai.call.cost_micros'
  | 'ai.call.failover'
  | 'budget.rejected'
  | 'queue.depth'
  | 'queue.age_ms'
  | 'worker.saturation'
  | 'provider.failure'
  | 'cache.hit'
  | 'cache.miss'
  | 'http.request.duration_ms'
  // Durable execution (`RUN-15`, `RUN-16`). A dead-lettered timer or outbox message is the
  // signal an operator pages on: it means work the platform promised itself has stopped.
  | 'durable.timer.fired'
  | 'durable.timer.dead_lettered'
  | 'durable.outbox.delivered'
  | 'durable.outbox.dead_lettered'
  | 'notify.webhook_delivery_recovered'
  // Agent surface (`UIK-13`). Answers "what did the agent do, on whose behalf, and was it
  // confirmed" without joining four tables.
  | 'agent.tool.invoked';

export interface Metrics {
  counter(name: MetricName, value: number, labels: Record<string, string>): void;
  histogram(name: MetricName, value: number, labels: Record<string, string>): void;
  gauge(name: MetricName, value: number, labels: Record<string, string>): void;
}

export const REQUIRED_LABELS: Record<MetricName, string[]> = {
  'run.started': ['product_id', 'capability_id'],
  'run.completed': ['product_id', 'capability_id', 'status'],
  'run.failed': ['product_id', 'capability_id', 'error_class'],
  'run.duration_ms': ['product_id', 'capability_id'],
  'step.duration_ms': ['product_id', 'capability_id', 'step_name'],
  'ai.call.latency_ms': ['product_id', 'provider', 'model'],
  'ai.call.cost_micros': ['product_id', 'provider', 'model'],
  'ai.call.failover': ['product_id', 'provider_from', 'provider_to'],
  'budget.rejected': ['product_id', 'source'],
  'queue.depth': ['product_id', 'concurrency_class'],
  'queue.age_ms': ['product_id'],
  'worker.saturation': ['concurrency_class'],
  'provider.failure': ['provider', 'error_code'],
  'cache.hit': ['product_id', 'cache'],
  'cache.miss': ['product_id', 'cache'],
  'http.request.duration_ms': ['route', 'method', 'status_code'],
  'durable.timer.fired': ['handler_name'],
  'durable.timer.dead_lettered': ['handler_name'],
  'durable.outbox.delivered': ['topic'],
  'durable.outbox.dead_lettered': ['topic'],
  'notify.webhook_delivery_recovered': ['delivery_id'],
  'agent.tool.invoked': ['tool_name', 'source', 'outcome'],
};

const ALLOWED: ReadonlySet<string> = new Set<string>([
  'run.started',
  'run.completed',
  'run.failed',
  'run.duration_ms',
  'step.duration_ms',
  'ai.call.latency_ms',
  'ai.call.cost_micros',
  'ai.call.failover',
  'budget.rejected',
  'queue.depth',
  'queue.age_ms',
  'worker.saturation',
  'provider.failure',
  'cache.hit',
  'cache.miss',
  'http.request.duration_ms',
  'durable.timer.fired',
  'durable.timer.dead_lettered',
  'durable.outbox.delivered',
  'durable.outbox.dead_lettered',
  'notify.webhook_delivery_recovered',
  'agent.tool.invoked',
]);

export function createMetrics(
  cfg: ObsConfig,
  clock: Clock,
  store: { metrics: unknown[] },
  exporters: { exportMetric(row: unknown): void }[],
): Metrics {
  function emitProviderFailure(errorCode: string): void {
    try {
      let metricId: string;
      try {
        metricId = ulidGenerator.next('met');
      } catch {
        metricId = 'met_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
      }
      const occurredAt = clock.now().toISOString();
      const row: Record<string, unknown> = {
        metric_id: metricId,
        name: 'provider.failure',
        value: 1,
        labels_json: { provider: 'obs', error_code: errorCode },
        occurred_at: occurredAt,
        tenant_id: null,
        product_id: null,
      };
      try {
        store.metrics.push(row);
      } catch {}
      for (const ex of exporters) {
        try {
          ex.exportMetric(row);
        } catch {}
      }
      try {
        const meter = otelMetrics.getMeter(cfg.serviceName);
        const c = meter.createCounter('provider.failure');
        c.add(1, { provider: 'obs', error_code: errorCode });
      } catch {}
    } catch {}
  }

  function record(
    name: string,
    value: number,
    labels: Record<string, string>,
    kind: 'counter' | 'histogram' | 'gauge',
  ): void {
    try {
      if (!ALLOWED.has(name)) {
        emitProviderFailure('invalid_metric_name');
        return;
      }
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        emitProviderFailure('invalid_metric_value');
        return;
      }
      const metricName = name as MetricName;
      const required = REQUIRED_LABELS[metricName] ?? [];
      let outLabels: Record<string, string> = { ...(labels ?? {}) };
      const missing = required.filter((k) => !(k in outLabels));
      if (missing.length > 0) {
        outLabels = { ...outLabels, label_error: 'true' };
      }
      let metricId: string;
      try {
        metricId = ulidGenerator.next('met');
      } catch {
        metricId = 'met_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
      }
      const occurredAt = clock.now().toISOString();
      const row: Record<string, unknown> = {
        metric_id: metricId,
        name: metricName,
        value,
        labels_json: outLabels,
        occurred_at: occurredAt,
        tenant_id: (outLabels as Record<string, string>)['tenant_id'] ?? null,
        product_id: (outLabels as Record<string, string>)['product_id'] ?? null,
      };
      try {
        store.metrics.push(row);
      } catch {}
      for (const ex of exporters) {
        try {
          // exporter is synchronous per spec; wrap try-catch
          ex.exportMetric(row);
        } catch {}
      }
      try {
        const meter = otelMetrics.getMeter(cfg.serviceName);
        if (kind === 'counter') {
          try {
            const c = meter.createCounter(metricName);
            c.add(value, outLabels);
          } catch {}
        } else if (kind === 'histogram') {
          try {
            const h = meter.createHistogram(metricName);
            h.record(value, outLabels);
          } catch {}
        } else {
          try {
            const g = meter.createGauge(metricName) as unknown as {
              record?: (v: number, l: unknown) => void;
              add?: (v: number, l: unknown) => void;
            };
            if (typeof g.record === 'function') g.record(value, outLabels);
            else if (typeof g.add === 'function') g.add(value, outLabels);
          } catch {}
        }
      } catch {}
    } catch {
      try {
        console.error('metrics record failed');
      } catch {}
    }
  }

  return {
    counter(name: MetricName, value: number, labels: Record<string, string>): void {
      record(name as string, value, labels, 'counter');
    },
    histogram(name: MetricName, value: number, labels: Record<string, string>): void {
      record(name as string, value, labels, 'histogram');
    },
    gauge(name: MetricName, value: number, labels: Record<string, string>): void {
      record(name as string, value, labels, 'gauge');
    },
  };
}
