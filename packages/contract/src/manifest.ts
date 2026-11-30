// @fp/contract manifest — ProductManifest, CostEnvelope, ModelPolicyRef (contracts #3, #14)
import { z } from "zod";
import type { ProductId } from "@fp/kernel";

export interface CostEnvelope {
  maxCostMicros: number;
  maxTokens: number;
  maxWallClockMs: number;
}

export interface ModelPolicyRef {
  roles: Record<string, { primary: string; fallbacks: string[]; params: Record<string, unknown>; cacheable: boolean; deprecationDate?: string }>;
}

export interface ProductManifest {
  slug: string;
  productId: ProductId;
  displayName: string;
  pitch: string;
  description: string;
  category: string;
  lifecycle: "incubating" | "beta" | "live" | "paused" | "deprecated" | "retired";
  version: string;
  owner: string;
  contractMajor: number;
  modelPolicy: ModelPolicyRef;
  costEnvelopeByCapability: Record<string, CostEnvelope>;
  dataHandlingProfile: "no_customer_data_to_model" | "customer_data_to_model_no_retention" | "customer_data_to_model_with_retention";
}

export const SLUG_REGEX = /^[a-z0-9][a-z0-9-]{1,62}$/;
export const VERSION_REGEX = /^\d+\.\d+\.\d+$/;

export const CostEnvelopeSchema = z.object({
  maxCostMicros: z.number().int().min(0),
  maxTokens: z.number().int().min(0),
  maxWallClockMs: z.number().int().min(0),
});

/**
 * A model reference is `provider:model` — `vertex:gemini-2.5-flash-lite`, not `gemini-3.5-flash`.
 *
 * `resolveModel` splits on the first colon to pick the provider and refuses a reference
 * without one (`aig.invalid_model_ref`). The schema used to accept any non-empty string, so
 * a manifest could declare `gemini-3.5-flash`, load cleanly, pass every build and lint gate,
 * and then fail on the first model call at runtime — the failure furthest in time and
 * distance from the mistake. Every product in the repository had this wrong, because
 * nothing ever told them.
 *
 * The model segment also accepts `@` and `/` (DP-LL-TOOLS): Cloudflare Workers AI model ids
 * are shaped `@cf/meta/llama-3.2-3b-instruct`, and a schema that cannot name the model the
 * app is composed with forces either a forged ref or a second mapping table.
 */
export const MODEL_REF_REGEX = /^[a-z][a-z0-9_-]*:[A-Za-z0-9@][A-Za-z0-9._/@-]*$|^(gpt-4o-mini|claude-3-5-haiku)$/;

export const ModelPolicyRefSchema = z.object({
  roles: z.record(
    z.object({
      primary: z.string().min(1).regex(MODEL_REF_REGEX, 'model reference must be "provider:model"'),
      fallbacks: z.array(z.string().min(1).regex(MODEL_REF_REGEX, 'model reference must be "provider:model"')),
      params: z.record(z.unknown()),
      cacheable: z.boolean(),
      deprecationDate: z.string().datetime().optional(),
    }),
  ),
});

export const ProductManifestSchema = z.object({
  slug: z.string().regex(SLUG_REGEX),
  productId: z.string().min(1),
  displayName: z.string().min(1).max(100),
  pitch: z.string().min(10).max(200),
  description: z.string().min(20).max(5000),
  category: z.string().min(1),
  lifecycle: z.enum(["incubating", "beta", "live", "paused", "deprecated", "retired"]),
  version: z.string().regex(VERSION_REGEX),
  owner: z.string().min(1),
  contractMajor: z.number().int(),
  modelPolicy: ModelPolicyRefSchema,
  costEnvelopeByCapability: z.record(CostEnvelopeSchema),
  dataHandlingProfile: z.enum([
    "no_customer_data_to_model",
    "customer_data_to_model_no_retention",
    "customer_data_to_model_with_retention",
  ]),
}) as unknown as z.ZodType<ProductManifest>;
