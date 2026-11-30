// @fp/contract define
import { z } from "zod";
import { ok, err, makeError } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import type { ProductManifest } from "./manifest.js";
import { ProductManifestSchema } from "./manifest.js";
import type { CapabilityDescriptor, CapabilityHandler } from "./capability.js";
import { CapabilityDescriptorSchema, capabilityKindOf, DETERMINISTIC_CAPABILITY_ERROR_CODES } from "./capability.js";
import type { ProductConfigSchema } from "./config.js";
import { KEY_REGEX } from "./config.js";
import type { EntityDeclaration } from "./entities.js";
import { EntityDeclarationSchema } from "./entities.js";
import type { EvalSuiteDeclaration } from "./evaluation.js";
import { EvalSuiteDeclarationSchema } from "./evaluation.js";
import type { PricingDeclaration } from "./pricing.js";
import { PricingDeclarationSchema } from "./pricing.js";
import type { UiSurfaceDeclaration } from "./ui.js";
import { UiSurfaceDeclarationSchema } from "./ui.js";
import type { TrustProfile } from "./trust.js";
import { TrustProfileSchema } from "./trust.js";
import type { PublicSurfaceDeclaration } from "./public-surface.js";
import { validatePublicSurface } from "./public-surface.js";

export const CONTRACT_MAJOR = 1;

export interface ProductDefinition<C> {
  manifest: ProductManifest;
  capabilities: CapabilityDescriptor<unknown, unknown>[];
  configSchema: ProductConfigSchema;
  dataModel: EntityDeclaration[];
  evaluation: EvalSuiteDeclaration;
  pricing: PricingDeclaration;
  ui: UiSurfaceDeclaration;
  trust: TrustProfile;
  handlers: Record<string, () => Promise<{ default: CapabilityHandler<unknown, unknown, C> }>>;
  publicSurface?: PublicSurfaceDeclaration;
}

/**
 * A `forge new` / `forge adopt` skeleton is deliberately full of `__FILL_REQUIRED_*`
 * markers (`FRG-01`: an unresolved decision is an explicit marker, never a silent
 * default) and therefore cannot validate — it is not meant to. Throwing on it at
 * import time would make the freshly generated product the reason `apps/api` refuses
 * to boot and the catalog projection fails, so the one command this repository exists
 * to run would break the repository (TEST_PLAN D-39). The release gate
 * (`includeBelowListed: true`) still validates the skeleton and still reports why it
 * fails; the serving surfaces skip it by lifecycle before validation.
 */
function containsFillMarker(value: unknown, seen: Set<unknown> = new Set()): boolean {
  if (typeof value === "string") return value.includes("__FILL_REQUIRED_");
  if (typeof value !== "object" || value === null) return false;
  if (seen.has(value)) return false;
  seen.add(value);
  if (Array.isArray(value)) return value.some((v) => containsFillMarker(v, seen));
  return Object.values(value as Record<string, unknown>).some((v) => containsFillMarker(v, seen));
}

export function defineProduct<C>(def: ProductDefinition<C>): ProductDefinition<C> {
  const env = typeof process !== "undefined" ? (process as unknown as { env: Record<string, string | undefined> }).env?.NODE_ENV : "production";
  const ci = typeof process !== "undefined" ? (process as unknown as { env: Record<string, string | undefined> }).env?.CI : undefined;
  if (env === "development" || env === "test" || ci === "true") {
    if (containsFillMarker(def)) return def;
    const result = validateProductDefinition(def as unknown);
    if (result.status === "error") {
      throw new Error("defineProduct: validation failed: " + result.error.operatorDetail);
    }
  }
  return def;
}

export function validateProductDefinition(value: unknown): Result<ProductDefinition<unknown>> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return err(
      makeError({
        class: "validation",
        code: "contract.not_an_object",
        userMessage: "Product definition must be an object.",
        operatorDetail: "validateProductDefinition: top-level is not an object",
        retryable: false,
      }),
    );
  }
  const def = value as Record<string, unknown>;
  const requiredKeys = ["manifest", "capabilities", "configSchema", "dataModel", "evaluation", "pricing", "ui", "trust", "handlers"] as const;
  const missing = requiredKeys.filter((k) => !(k in def));
  if (missing.length > 0) {
    return err(
      makeError({
        class: "validation",
        code: "contract.missing_key",
        userMessage: "Product definition is invalid.",
        operatorDetail: "validateProductDefinition: missing keys: " + missing.join(", "),
        retryable: false,
      }),
    );
  }
  const issues: string[] = [];
  let firstCode: string | null = null;
  const push = (code: string, detail: string): void => {
    if (!firstCode) firstCode = code;
    issues.push(detail);
  };
  const manifestRaw = def["manifest"];
  const manifestResult = ProductManifestSchema.safeParse(manifestRaw);
  if (!manifestResult.success) {
    const details = manifestResult.error.issues.map((i) => `manifest.${i.path.join(".")}: ${i.message}`).join("\n");
    push("contract.manifest_invalid", details);
  } else {
    const manifest = manifestResult.data as ProductManifest;
    if (manifest.contractMajor !== CONTRACT_MAJOR) {
      push("contract.major_mismatch", `contract.major_mismatch: expected ${CONTRACT_MAJOR} got ${manifest.contractMajor}`);
    }
  }
  const capsRaw = def["capabilities"];
  let capIds: string[] = [];
  if (!Array.isArray(capsRaw)) {
    push("contract.capability_invalid", "capabilities must be an array");
  } else if (capsRaw.length === 0) {
    push("contract.capability_invalid", "capabilities must have at least one entry");
  } else {
    const seen = new Set<string>();
    const dupes: string[] = [];
    for (let idx = 0; idx < capsRaw.length; idx++) {
      const c = capsRaw[idx] as Record<string, unknown>;
      const parsed = CapabilityDescriptorSchema.safeParse(c);
      if (!parsed.success) {
        const details = parsed.error.issues.map((i) => `capabilities[${idx}].${i.path.join(".")}: ${i.message}`).join("\n");
        push("contract.capability_invalid", details);
        if (c && typeof c === "object" && c !== null && "id" in c && typeof (c as Record<string, unknown>)["id"] === "string") {
          capIds.push((c as Record<string, unknown>)["id"] as string);
        }
        continue;
      }
      const cap = parsed.data as CapabilityDescriptor<unknown, unknown>;
      capIds.push(cap.id);
      if (seen.has(cap.id)) dupes.push(cap.id);
      else seen.add(cap.id);
      // DP-LL-CONTRACT A2 (LLK-02): a deterministic capability must declare an all-zero
      // cost envelope. Every numeric field is checked in interface-declared order, and the
      // first non-zero field is reported by name.
      if (capabilityKindOf(cap) === "deterministic") {
        const envelope = cap.costEnvelope as unknown as Record<string, unknown>;
        const fields = ["maxCostMicros", "maxTokens", "maxWallClockMs"];
        for (const field of fields) {
          const value = envelope[field];
          if (typeof value === "number" && value !== 0) {
            push(
              DETERMINISTIC_CAPABILITY_ERROR_CODES.nonZeroCost,
              `capability "${cap.id}" declares kind "deterministic" but costEnvelope.${field} is ${value}; a deterministic capability must declare an all-zero cost envelope`,
            );
            break;
          }
        }
      }
    }
    if (dupes.length > 0) push("contract.capability_invalid", `capabilities duplicate id: ${dupes.join(", ")}`);
    if (manifestResult.success) {
      const manifest = manifestResult.data as ProductManifest;
      const envelopeKeys = Object.keys(manifest.costEnvelopeByCapability ?? {});
      const missingKeys = capIds.filter((id) => !envelopeKeys.includes(id));
      const extraKeys = envelopeKeys.filter((k) => !capIds.includes(k));
      if (missingKeys.length > 0 || extraKeys.length > 0) {
        const detail = `contract.cost_envelope_mismatch: expected [${capIds.join(", ")}] got [${envelopeKeys.join(", ")}]`;
        push("contract.cost_envelope_mismatch", detail);
      }
    }
  }
  const csRaw = def["configSchema"];
  if (typeof csRaw !== "object" || csRaw === null || Array.isArray(csRaw)) {
    push("contract.config_invalid", "configSchema must be an object");
  } else {
    const cs = csRaw as Record<string, unknown>;
    const version = cs["version"];
    if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
      push("contract.config_invalid", "configSchema.version must be integer >=1");
    }
    const fields = cs["fields"];
    if (!Array.isArray(fields)) {
      push("contract.config_invalid", "configSchema.fields must be an array");
    } else {
      const seenKeys = new Set<string>();
      for (let idx = 0; idx < fields.length; idx++) {
        const f = fields[idx] as Record<string, unknown>;
        if (typeof f !== "object" || f === null || Array.isArray(f)) {
          push("contract.config_invalid", `configSchema.fields[${idx}] must be an object`);
          continue;
        }
        const key = f["key"];
        if (typeof key !== "string" || !KEY_REGEX.test(key)) {
          push("contract.config_invalid", `configSchema.fields[${idx}].key invalid: ${String(key)}`);
        } else if (seenKeys.has(key)) {
          push("contract.config_invalid", `configSchema.fields[${idx}].key duplicate: ${key}`);
        } else seenKeys.add(key);
        const type = f["type"];
        const validTypes = ["string", "number", "boolean", "enum", "string_list", "free_text"];
        if (typeof type !== "string" || !validTypes.includes(type)) {
          push("contract.config_invalid", `configSchema.fields[${idx}].type invalid: ${String(type)}`);
        }
        const scope = f["scope"];
        if (typeof scope !== "string" || !["platform", "tenant", "client"].includes(scope)) {
          push("contract.config_invalid", `configSchema.fields[${idx}].scope invalid: ${String(scope)}`);
        }
        const visibility = f["visibility"];
        if (typeof visibility !== "string" || !["tenant-editable", "operator-only"].includes(visibility)) {
          push("contract.config_invalid", `configSchema.fields[${idx}].visibility invalid: ${String(visibility)}`);
        }
        const effect = f["effect"];
        if (typeof effect !== "string" || effect.length < 10 || effect.length > 500) {
          push("contract.config_invalid", `configSchema.fields[${idx}].effect must be 10..500 chars`);
        }
        const maxLength = f["maxLength"];
        if (type === "free_text") {
          if (maxLength === undefined) {
            push("config.free_text_requires_max_length", `config.free_text_requires_max_length: key=${String(key)}`);
          } else if (typeof maxLength !== "number" || !Number.isInteger(maxLength) || maxLength < 1 || maxLength > 10000) {
            push("contract.config_invalid", `configSchema.fields[${idx}].maxLength must be 1..10000`);
          }
        } else if (maxLength !== undefined) {
          if (typeof maxLength !== "number" || !Number.isInteger(maxLength) || maxLength < 1 || maxLength > 10000) {
            push("contract.config_invalid", `configSchema.fields[${idx}].maxLength must be 1..10000`);
          }
        }
        const validation = (f as Record<string, unknown>)["validation"];
        const defaultVal = (f as Record<string, unknown>)["default"];
        if (!(validation instanceof z.ZodType)) {
          push("contract.config_invalid", `configSchema.fields[${idx}].validation must be a ZodType`);
        } else {
          const res = (validation as z.ZodType<unknown>).safeParse(defaultVal);
          if (!res.success) {
            const msg = res.error.issues.map((i) => i.message).join(", ");
            push("contract.config_invalid", `configSchema.fields[${idx}].default fails validation: ${msg}`);
          }
        }
      }
    }
    const migrations = cs["migrations"];
    if (!Array.isArray(migrations)) {
      push("contract.config_invalid", "configSchema.migrations must be an array");
    } else {
      for (let idx = 0; idx < migrations.length; idx++) {
        const m = migrations[idx] as Record<string, unknown>;
        if (typeof m !== "object" || m === null || Array.isArray(m)) {
          push("contract.config_invalid", `configSchema.migrations[${idx}] must be an object`);
          continue;
        }
        const from = m["from"];
        const to = m["to"];
        const migrate = m["migrate"];
        if (typeof from !== "number" || !Number.isInteger(from)) {
          push("contract.config_invalid", `configSchema.migrations[${idx}].from must be integer`);
        }
        if (typeof to !== "number" || !Number.isInteger(to) || (typeof from === "number" && to !== (from as number) + 1)) {
          push("contract.config_invalid", `configSchema.migrations[${idx}].to must be from+1`);
        }
        if (typeof migrate !== "function") {
          push("contract.config_invalid", `configSchema.migrations[${idx}].migrate must be a function`);
        }
      }
    }
  }
  const dmRaw = def["dataModel"];
  if (!Array.isArray(dmRaw)) {
    push("contract.entity_invalid", "dataModel must be an array");
  } else {
    for (let idx = 0; idx < dmRaw.length; idx++) {
      const e = dmRaw[idx];
      const parsed = EntityDeclarationSchema.safeParse(e);
      if (!parsed.success) {
        const details = parsed.error.issues.map((i) => `dataModel[${idx}].${i.path.join(".")}: ${i.message}`).join("\n");
        push("contract.entity_invalid", details);
        continue;
      }
      const entity = parsed.data as EntityDeclaration;
      if (entity.tenantColumn !== "tenant_id") push("contract.entity_invalid", `entity.${entity.name}: tenantColumn must be tenant_id`);
      const hasIdUuid = entity.columns.some((col) => col.name === "id" && col.type === "uuid");
      if (!hasIdUuid) push("contract.entity_invalid", `entity.${entity.name}: must have id column of type uuid`);
    }
  }
  const evalRaw = def["evaluation"];
  const evalRes = EvalSuiteDeclarationSchema.safeParse(evalRaw);
  if (!evalRes.success) {
    const details = evalRes.error.issues.map((i) => `evaluation.${i.path.join(".")}: ${i.message}`).join("\n");
    push("contract.evaluation_invalid", details);
  }
  const pricingRaw = def["pricing"];
  const pricingRes = PricingDeclarationSchema.safeParse(pricingRaw);
  if (!pricingRes.success) {
    const details = pricingRes.error.issues.map((i) => `pricing.${i.path.join(".")}: ${i.message}`).join("\n");
    const hasMissingPrice = pricingRes.error.issues.some((i) => String(i.message).includes("customizationStartingPrice"));
    if (hasMissingPrice) push("pricing.missing_starting_price", details);
    else push("contract.pricing_invalid", details);
  } else {
    const pricing = pricingRes.data as PricingDeclaration;
    if (pricing.customizationOffered && !pricing.customizationStartingPrice) push("pricing.missing_starting_price", "pricing.missing_starting_price: customizationOffered true requires customizationStartingPrice");
  }
  const uiRaw = def["ui"];
  const uiRes = UiSurfaceDeclarationSchema.safeParse(uiRaw);
  if (!uiRes.success) {
    const details = uiRes.error.issues.map((i) => `ui.${i.path.join(".")}: ${i.message}`).join("\n");
    push("contract.ui_invalid", details);
  }
  const trustRaw = def["trust"];
  const trustRes = TrustProfileSchema.safeParse(trustRaw);
  if (!trustRes.success) {
    const details = trustRes.error.issues.map((i) => `trust.${i.path.join(".")}: ${i.message}`).join("\n");
    push("contract.trust_invalid", details);
  }
  const publicSurfaceRes = validatePublicSurface(def as unknown as ProductDefinition<unknown>);
  if (publicSurfaceRes.status === "error") {
    push(publicSurfaceRes.error.code, publicSurfaceRes.error.operatorDetail);
  }
  const handlersRaw = def["handlers"];
  if (typeof handlersRaw !== "object" || handlersRaw === null || Array.isArray(handlersRaw)) {
    push("contract.missing_handler", "handlers must be an object");
  } else {
    const handlers = handlersRaw as Record<string, unknown>;
    const handlerKeys = Object.keys(handlers);
    for (const capId of capIds) {
      if (!(capId in handlers)) {
        push("contract.missing_handler", `contract.missing_handler: ${capId}`);
      } else {
        const thunk = handlers[capId];
        if (typeof thunk !== "function") push("contract.missing_handler", `handlers[${capId}] must be a function`);
        else if ((thunk as Function).length !== 0) push("contract.missing_handler", `handlers[${capId}] must be a thunk with length 0`);
      }
    }
    for (const key of handlerKeys) {
      if (!capIds.includes(key)) push("contract.missing_handler", `handlers has extra key not matching capability id: ${key}`);
    }
  }
  if (issues.length > 0) {
    return err(makeError({ class: "validation", code: firstCode ?? "contract.invalid", userMessage: "Product definition is invalid.", operatorDetail: issues.join("\n"), retryable: false }));
  }
  return ok(def as unknown as ProductDefinition<unknown>);
}
