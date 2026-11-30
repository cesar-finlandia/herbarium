import { z } from 'zod';
import type { RedactionPolicy } from '@fp/kernel';
import { ok, err, makeError } from '@fp/kernel';
import type { Result } from '@fp/kernel';

const Z_SERVICE = z.enum(['web', 'api', 'worker', 'herbarium']);
const Z_EXPORTER = z.enum(['console', 'file', 'otlp']);
const Z_SAMPLING = z.object({
  log: z.number().min(0).max(1),
  trace: z.number().min(0).max(1),
  ai_trace: z.number().min(0).max(1),
});
const Z_RETENTION = z.object({
  log: z.number().int().min(1).max(3650),
  trace: z.number().int().min(1).max(3650),
  ai_trace: z.number().int().min(1).max(3650),
  analytics: z.number().int().min(1).max(3650),
});
const Z_REDACTION = z.object({
  classes: z.array(z.enum(['pii_name', 'pii_email', 'pii_phone', 'pii_address', 'secret', 'financial', 'health', 'customer_content'])),
  mode: z.enum(['remove', 'tokenize']),
  detectors: z.array(z.enum(['email', 'iban', 'credit_card', 'api_key', 'jwt', 'phone', 'ipv4'])),
});

export const FILE_EXPORTER_PATH = './.local/obs' as const;
export const FILE_ROTATION_BYTES = 10485760 as const;

export const zObsConfig = z
  .object({
    serviceName: Z_SERVICE,
    releaseVersion: z.string().min(1).max(64),
    exporters: z.array(Z_EXPORTER).min(1),
    otlpEndpoint: z.string().url().optional(),
    sampling: Z_SAMPLING,
    redactionPolicy: Z_REDACTION,
    retentionDays: Z_RETENTION,
  })
  .superRefine((v, ctx) => {
    if (v.exporters.includes('otlp') && !v.otlpEndpoint) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'otlpEndpoint required when exporters includes otlp',
        path: ['otlpEndpoint'],
      });
    }
  });

export type ObsConfig = z.infer<typeof zObsConfig>;

export const DEFAULT_OBS_CONFIG: ObsConfig = {
  serviceName: 'api',
  releaseVersion: '0.1.0',
  exporters: ['console'],
  sampling: { log: 1.0, trace: 0.1, ai_trace: 1.0 },
  redactionPolicy: { classes: ['pii_email', 'secret'], mode: 'remove', detectors: ['email', 'api_key'] },
  retentionDays: { log: 30, trace: 14, ai_trace: 30, analytics: 90 },
};

export function validateObsConfig(v: unknown): Result<ObsConfig> {
  const parsed = zObsConfig.safeParse(v);
  if (parsed.success) {
    return ok(parsed.data);
  }
  const issues = parsed.error.issues.map((i) => i.path.join('.') + ': ' + i.message);
  return err(
    makeError({
      class: 'validation',
      code: 'observability.invalid_config',
      userMessage: 'Invalid observability config.',
      operatorDetail: issues.join('\n'),
      retryable: false,
    }),
  );
}
