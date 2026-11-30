import type { CorrelationSet } from '@fp/kernel';
import type { SpanPort } from '@fp/contract';
import type { ObsConfig } from './config.js';
import type { Clock } from '@fp/kernel';
import { redact } from '@fp/kernel';
import { ulidGenerator } from '@fp/kernel';
import { trace, context } from '@opentelemetry/api';

export function mapNameToKind(name: string): 'request' | 'run' | 'step' | 'ai_call' | 'tool_call' {
  if (name.startsWith('http.')) return 'request';
  if (name.startsWith('run.')) return 'run';
  if (name.startsWith('step.')) return 'step';
  if (name.startsWith('ai.')) return 'ai_call';
  if (name.startsWith('tool.')) return 'tool_call';
  return 'request';
}

export function createSpanPort(
  correlation: CorrelationSet,
  cfg: ObsConfig,
  clock: Clock,
  store: { spans: unknown[] },
  exporters: { exportSpan(row: unknown): void }[],
): SpanPort {
  const traceId = (correlation as unknown as { traceId: unknown }).traceId;
  const releaseVersion = (correlation as unknown as { releaseVersion: unknown }).releaseVersion;
  const hasTrace = typeof traceId === 'string' && traceId.length > 0;
  const hasRelease = typeof releaseVersion === 'string' && releaseVersion.length > 0;
  const noOp: SpanPort = { start() { return { end() {} }; } };
  if (!hasTrace || !hasRelease) {
    return noOp;
  }
  try {
    if (Math.random() >= cfg.sampling.trace) {
      return noOp;
    }
  } catch {
    return noOp;
  }

  return {
    start(name: string, attrs?: Record<string, unknown>): { end(attrs?: Record<string, unknown>): void } {
      try {
        let spanName = name;
        if (typeof spanName !== 'string' || spanName.length < 1 || spanName.length > 256) {
          spanName = 'invalid_span_name';
        }
        let redactedAttrs: Record<string, unknown> = {};
        try {
          const r = redact(attrs ?? {}, cfg.redactionPolicy);
          if (r.output !== null && typeof r.output === 'object' && !Array.isArray(r.output)) {
            redactedAttrs = r.output as Record<string, unknown>;
          } else if (r.output !== null && typeof r.output !== 'object') {
            redactedAttrs = { value: r.output } as Record<string, unknown>;
          }
        } catch {
          redactedAttrs = {};
        }
        const kind = mapNameToKind(spanName);
        let parentSpanId: string | null = null;
        try {
          const activeCtx = context.active();
          const span = trace.getSpan(activeCtx);
          const sc = span?.spanContext();
          if (sc && sc.spanId) parentSpanId = sc.spanId;
        } catch {
          parentSpanId = null;
        }
        let spanId: string;
        try {
          spanId = ulidGenerator.next('span');
        } catch {
          spanId = 'span_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
        }
        const startedAt = clock.now();
        const row: Record<string, unknown> = {
          span_id: spanId,
          trace_id: String(correlation.traceId),
          parent_span_id: parentSpanId,
          name: spanName,
          kind,
          started_at: startedAt.toISOString(),
          ended_at: null,
          duration_ms: null,
          status: null,
          error_code: null,
          attributes_json: redactedAttrs,
          tenant_id: (correlation as { tenantId?: unknown }).tenantId != null ? String((correlation as { tenantId?: unknown }).tenantId) : null,
          product_id: (correlation as { productId?: unknown }).productId != null ? String((correlation as { productId?: unknown }).productId) : null,
          run_id: (correlation as { runId?: unknown }).runId != null ? String((correlation as { runId?: unknown }).runId) : null,
          release_version: String(correlation.releaseVersion),
          service_name: cfg.serviceName,
        };
        try {
          store.spans.push(row);
        } catch {}
        let otelSpan: ReturnType<ReturnType<typeof trace.getTracer>['startSpan']> | null = null;
        try {
          const tracer = trace.getTracer('observability');
          const flatAttrs: Record<string, string | number | boolean> = {};
          for (const [k, v] of Object.entries(redactedAttrs)) {
            if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
              flatAttrs[k] = v;
            } else {
              try {
                flatAttrs[k] = JSON.stringify(v);
              } catch {
                flatAttrs[k] = String(v);
              }
            }
          }
          otelSpan = tracer.startSpan(spanName, { attributes: flatAttrs as unknown as never });
        } catch {
          otelSpan = null;
        }
        let ended = false;
        return {
          end(endAttrs?: Record<string, unknown>): void {
            try {
              if (ended) return;
              ended = true;
              let redactedEnd: Record<string, unknown> = {};
              try {
                const r2 = redact(endAttrs ?? {}, cfg.redactionPolicy);
                if (r2.output !== null && typeof r2.output === 'object' && !Array.isArray(r2.output)) {
                  redactedEnd = r2.output as Record<string, unknown>;
                }
              } catch {
                redactedEnd = {};
              }
              const endedAt = clock.now();
              const durationMs = endedAt.getTime() - startedAt.getTime();
              const merged: Record<string, unknown> = { ...redactedAttrs, ...redactedEnd };
              (row as Record<string, unknown>).ended_at = endedAt.toISOString();
              (row as Record<string, unknown>).duration_ms = durationMs;
              (row as Record<string, unknown>).attributes_json = merged;
              try {
                if (otelSpan) {
                  const flatEnd: Record<string, string | number | boolean> = {};
                  for (const [k, v] of Object.entries(redactedEnd)) {
                    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') flatEnd[k] = v;
                    else {
                      try { flatEnd[k] = JSON.stringify(v); } catch { flatEnd[k] = String(v); }
                    }
                  }
                  try { (otelSpan as unknown as { setAttributes: (a: unknown) => void }).setAttributes(flatEnd); } catch {}
                  try { (otelSpan as unknown as { end: (t?: Date) => void }).end(endedAt); } catch { try { (otelSpan as unknown as { end: () => void }).end(); } catch {} }
                }
              } catch {}
              for (const ex of exporters) {
                try { ex.exportSpan(row); } catch {}
              }
            } catch {}
          },
        };
      } catch {
        return { end() {} };
      }
    },
  };
}
