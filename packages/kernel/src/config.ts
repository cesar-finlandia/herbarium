import { z } from 'zod';
import { err, ok } from './result.js';
import { makeError } from './errors.js';
import type { Result } from './result.js';

export interface ConfigSchema<T> {
  readonly shape: z.ZodRawShape;
  readonly _type: T;
}

export function defineConfigSchema<T>(shape: z.ZodRawShape): ConfigSchema<T> {
  return Object.freeze({ shape, _type: undefined as unknown as T });
}

export function loadConfig<T>(
  schema: ConfigSchema<T>,
  env: Record<string, string | undefined>,
): Result<T> {
  const zodSchema = z.object(schema.shape);
  const res = zodSchema.safeParse(env);
  if (res.success) {
    return ok(res.data as T);
  }
  const detail = res.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
  return err(
    makeError({
      class: 'validation',
      code: 'kernel.invalid_config',
      userMessage: 'Invalid configuration.',
      operatorDetail: detail,
      retryable: false,
    }),
  );
}
