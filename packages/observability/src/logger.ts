import type { CorrelationSet } from '@fp/kernel';
import type { LogPort } from '@fp/contract';
import type { ObsConfig } from './config.js';
import type { Clock } from '@fp/kernel';
import { redact } from '@fp/kernel';
import { ulidGenerator } from '@fp/kernel';

export function createLogPort(
  correlation: CorrelationSet,
  cfg: ObsConfig,
  clock: Clock,
  store: { logs: unknown[] },
  exporters: { exportLog(row: unknown): void }[],
): LogPort {
  const traceId = (correlation as unknown as { traceId: unknown }).traceId;
  const releaseVersion = (correlation as unknown as { releaseVersion: unknown }).releaseVersion;
  const hasTrace = typeof traceId === 'string' && traceId.length > 0;
  const hasRelease = typeof releaseVersion === 'string' && releaseVersion.length > 0;
  if (!hasTrace || !hasRelease) {
    return {
      debug() {},
      info() {},
      warn() {},
      error() {},
    };
  }

  function makeRow(level: string, msg: string, fields: Record<string, unknown> | undefined): void {
    try {
      if (Math.random() >= cfg.sampling.log) {
        return;
      }
      let redactedMsg: string = msg;
      let redactedFields: Record<string, unknown> = fields ?? {};
      let findings: unknown[] = [];
      try {
        const res = redact({ msg, fields: fields ?? {} }, cfg.redactionPolicy);
        const out = res.output as { msg?: unknown; fields?: unknown };
        if (typeof out.msg === 'string') redactedMsg = out.msg;
        if (out.fields !== null && typeof out.fields === 'object' && !Array.isArray(out.fields)) {
          redactedFields = out.fields as Record<string, unknown>;
        }
        findings = res.findings as unknown[];
      } catch {
        findings = [];
      }
      if (typeof redactedMsg !== 'string') redactedMsg = String(redactedMsg);
      if (redactedMsg.length > 2000) {
        redactedMsg = redactedMsg.slice(0, 2000);
      }
      let fieldsJsonStr: string;
      try {
        fieldsJsonStr = JSON.stringify(redactedFields);
      } catch {
        fieldsJsonStr = '{}';
        redactedFields = {};
      }
      let fieldsTruncated = false;
      let fieldsJson: unknown = redactedFields;
      if (fieldsJsonStr.length > 8192) {
        fieldsTruncated = true;
        const truncated = fieldsJsonStr.slice(0, 8192);
        try {
          fieldsJson = JSON.parse(truncated);
        } catch {
          fieldsJson = { truncated: true };
        }
      }
      let logId: string;
      try {
        logId = ulidGenerator.next('log');
      } catch {
        logId = 'log_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
      }
      const occurredAt = clock.now().toISOString();
      const row: Record<string, unknown> = {
        log_id: logId,
        occurred_at: occurredAt,
        level,
        message: redactedMsg,
        fields_json: fieldsJson,
        trace_id: String(correlation.traceId),
        run_id: (correlation as { runId?: unknown }).runId != null ? String((correlation as { runId?: unknown }).runId) : null,
        step_id: (correlation as { stepId?: unknown }).stepId != null ? String((correlation as { stepId?: unknown }).stepId) : null,
        tenant_id: (correlation as { tenantId?: unknown }).tenantId != null ? String((correlation as { tenantId?: unknown }).tenantId) : null,
        product_id: (correlation as { productId?: unknown }).productId != null ? String((correlation as { productId?: unknown }).productId) : null,
        capability_id: (correlation as { capabilityId?: unknown }).capabilityId != null ? String((correlation as { capabilityId?: unknown }).capabilityId) : null,
        principal_id: (correlation as { principalId?: unknown }).principalId != null ? String((correlation as { principalId?: unknown }).principalId) : null,
        release_version: String(correlation.releaseVersion),
        service_name: cfg.serviceName,
        fields_truncated: fieldsTruncated,
        redaction_findings_json: findings,
      };
      try {
        store.logs.push(row);
      } catch {}
      for (const ex of exporters) {
        try {
          ex.exportLog(row);
        } catch {}
      }
    } catch {}
  }

  return {
    debug(msg: string, fields?: Record<string, unknown>): void {
      makeRow('debug', msg, fields);
    },
    info(msg: string, fields?: Record<string, unknown>): void {
      makeRow('info', msg, fields);
    },
    warn(msg: string, fields?: Record<string, unknown>): void {
      makeRow('warn', msg, fields);
    },
    error(msg: string, fields?: Record<string, unknown>): void {
      makeRow('error', msg, fields);
    },
  };
}
