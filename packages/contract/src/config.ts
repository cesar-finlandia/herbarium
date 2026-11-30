// @fp/contract config — ProductConfigSchema, ConfigFieldSpec, ConfigMigration, resolveConfig (contract #5)
import { z } from "zod";
import type { Result } from "@fp/kernel";
import { ok, err, makeError } from "@fp/kernel";

export const KEY_REGEX = /^[a-z][a-zA-Z0-9_.]{2,63}$/;

export interface ConfigFieldSpec {
  key: string;
  type: 'string' | 'number' | 'boolean' | 'enum' | 'string_list' | 'free_text';
  validation: z.ZodType<unknown>;
  default: unknown;
  scope: 'platform' | 'tenant' | 'client';
  visibility: 'tenant-editable' | 'operator-only';
  effect: string;
  maxLength?: number;
  ownerModule?: string;
}

export interface ConfigMigration {
  from: number;
  to: number;
  migrate(old: Record<string, unknown>): Record<string, unknown>;
}

export interface ProductConfigSchema {
  version: number;
  fields: ConfigFieldSpec[];
  migrations: ConfigMigration[];
}

export function resolveConfig(
  schema: ProductConfigSchema,
  layers: { productDefaults: Record<string, unknown>; tenant: Record<string, unknown>; client: Record<string, unknown> },
): Result<Record<string, unknown>> {
  try {
    const knownKeys = new Set(schema.fields.map((f) => f.key));
    const fieldByKey = new Map<string, ConfigFieldSpec>();
    for (const f of schema.fields) fieldByKey.set(f.key, f);

    const base: Record<string, unknown> = {};
    for (const field of schema.fields) {
      base[field.key] = field.default;
    }

    const issues: string[] = [];
    const codes: string[] = [];

    for (const key of Object.keys(layers.tenant)) {
      if (!knownKeys.has(key)) {
        issues.push(`resolveConfig: unknown tenant key ${key}`);
        codes.push("config.unknown_key");
      }
    }
    for (const key of Object.keys(layers.client)) {
      if (!knownKeys.has(key)) {
        issues.push(`resolveConfig: unknown client key ${key}`);
        codes.push("config.unknown_key");
      }
    }

    for (const key of Object.keys(layers.tenant)) {
      const field = fieldByKey.get(key);
      if (field && field.scope === "platform") {
        issues.push(`resolveConfig: scope violation tenant key ${key} is platform scoped`);
        codes.push("config.scope_violation");
      }
    }
    for (const key of Object.keys(layers.client)) {
      const field = fieldByKey.get(key);
      if (field && field.scope === "platform") {
        issues.push(`resolveConfig: scope violation client key ${key} is platform scoped`);
        codes.push("config.scope_violation");
      }
    }

    const merged1: Record<string, unknown> = { ...base, ...layers.tenant };
    const merged2: Record<string, unknown> = { ...merged1, ...layers.client };

    for (const field of schema.fields) {
      const value = merged2[field.key];
      const result = field.validation.safeParse(value);
      if (!result.success) {
        const msg = result.error.issues.map((i) => i.message).join(", ");
        issues.push(`resolveConfig: validation failed for key ${field.key}: ${msg}`);
        if (!codes.includes("config.validation_failed")) codes.push("config.validation_failed");
      }
      if (field.type === "free_text" && value !== undefined) {
        const len = String(value).length;
        if (field.maxLength !== undefined && len > field.maxLength) {
          issues.push(`resolveConfig: free_text too long for key ${field.key}: ${len} > ${field.maxLength}`);
          codes.push("config.free_text_too_long");
        }
      }
    }

    if (issues.length > 0) {
      const code = codes[0] ?? "config.validation_failed";
      return err(
        makeError({
          class: "validation",
          code,
          userMessage: "Configuration is invalid.",
          operatorDetail: issues.join("\n"),
          retryable: false,
        }),
      );
    }

    return ok(merged2);
  } catch (e) {
    return err(
      makeError({
        class: "internal",
        code: "config.internal_error",
        userMessage: "Configuration resolution failed.",
        operatorDetail: String((e as Error)?.message ?? String(e)),
        retryable: false,
      }),
    );
  }
}
