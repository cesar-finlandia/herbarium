import type { PlatformError } from '@fp/kernel';
import type { CorrelationSet } from '@fp/kernel';
import type { ObsConfig } from './config.js';
import type { Clock } from '@fp/kernel';
import { redact } from '@fp/kernel';
import { createLogPort } from './logger.js';

export function groupingKey(err: PlatformError): string {
  return `${err.code}:${err.class}`;
}

export function captureError(
  err: PlatformError,
  correlation: CorrelationSet,
  cfg: ObsConfig,
  clock: Clock,
  logStore: { logs: unknown[] },
  exporters: { exportLog(row: unknown): void }[],
): void {
  try {
    const groupKey = groupingKey(err);
    let redactedDetail: unknown = err.operatorDetail;
    try {
      const res = redact(err.operatorDetail, cfg.redactionPolicy);
      redactedDetail = res.output;
    } catch {}
    try {
      const logPort = createLogPort(correlation, cfg, clock, logStore, exporters);
      logPort.error(err.userMessage, {
        code: err.code,
        class: err.class,
        operatorDetail: redactedDetail as unknown as string,
        cause: String(err.cause ?? '').slice(0, 1000),
        groupKey,
      });
    } catch {}
    // mark active span status=error/error_code if span exists for traceId
    try {
      const maybeStore = logStore as unknown as { spans?: unknown[] };
      if (maybeStore.spans && Array.isArray(maybeStore.spans)) {
        const tid = String((correlation as unknown as { traceId: unknown }).traceId);
        for (let i = maybeStore.spans.length - 1; i >= 0; i--) {
          const s = maybeStore.spans[i] as Record<string, unknown>;
          if (s['trace_id'] === tid) {
            const endedAt = s['ended_at'];
            const status = s['status'];
            if (endedAt === null || endedAt === undefined || status === null || status === undefined) {
              (s as Record<string, unknown>)['status'] = 'error';
              (s as Record<string, unknown>)['error_code'] = err.code;
              break;
            }
          }
        }
        // fallback: if no open span, mark last matching traceId
        let found = false;
        for (let i = maybeStore.spans.length - 1; i >= 0; i--) {
          const s = maybeStore.spans[i] as Record<string, unknown>;
          if ((s as Record<string, unknown>)['status'] === 'error') { found = true; break; }
        }
        if (!found) {
          for (let i = maybeStore.spans.length - 1; i >= 0; i--) {
            const s = maybeStore.spans[i] as Record<string, unknown>;
            if (s['trace_id'] === tid) {
              (s as Record<string, unknown>)['status'] = 'error';
              (s as Record<string, unknown>)['error_code'] = err.code;
              break;
            }
          }
        }
      }
    } catch {}
  } catch (e) {
    try {
      console.error('captureError failed', e);
    } catch {}
    try {
      // emit provider.failure via console.error isolation, do not throw
    } catch {}
  }
}
