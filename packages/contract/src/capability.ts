// @fp/contract capability — CapabilityDescriptor, CapabilityHandler (contract #4)
import { z } from "zod";
import type { Result } from "@fp/kernel";
import type { ProductContext } from "./context.js";
import type { DeterministicProductContext } from "./context.js";
import { CostEnvelopeSchema } from "./manifest.js";
import type { CostEnvelope } from "./manifest.js";

export const CAPABILITY_ID_REGEX = /^[a-z][a-zA-Z0-9_.]{2,63}$/;

// DP-LL-CONTRACT (LLK-01): the deterministic capability kind. A deterministic capability
// costs nothing, creates no Run, and cannot reach a model. Absent means "run".
export type CapabilityKind = "deterministic" | "run";

export const DETERMINISTIC_CAPABILITY_ERROR_CODES = {
  nonZeroCost: "contract.deterministic_capability_has_cost",
  aiPortRequested: "contract.deterministic_capability_used_ai",
} as const;

export function capabilityKindOf(cap: CapabilityDescriptor<unknown, unknown>): CapabilityKind {
  return cap.kind ?? "run";
}

export interface CapabilityDescriptor<I, O> {
  id: string;
  label: string;
  kind?: CapabilityKind;
  input: z.ZodType<I>;
  output: z.ZodType<O>;
  idempotencyKey: (input: I) => string;
  durationBand: { p50Ms: number; maxMs: number };
  costEnvelope: CostEnvelope;
  concurrencyClass: "light" | "standard" | "heavy";
  visitorEligible: boolean;
  apiExposed: boolean;
  requiredEntitlement: string;
}

export type CapabilityHandler<I, O, C> = (input: I, ctx: ProductContext<C>) => Promise<Result<O>>;

// DP-LL-CONTRACT (LLK-03): the handler type for deterministic capabilities. The context
// omits the ai port at the type level, so naming ctx.ai is a compile error.
export type DeterministicCapabilityHandler<I, O, C> = (
  input: I,
  ctx: DeterministicProductContext<C>,
) => Promise<Result<O>>;

export const CapabilityDescriptorSchema = z.object({
  id: z.string().regex(CAPABILITY_ID_REGEX),
  label: z.string().min(1).max(100),
  kind: z.enum(["deterministic", "run"]).optional(),
  input: z.instanceof(z.ZodType as unknown as abstract new (...args: unknown[]) => any) as unknown as z.ZodType<unknown>,
  output: z.instanceof(z.ZodType as unknown as abstract new (...args: unknown[]) => any) as unknown as z.ZodType<unknown>,
  idempotencyKey: z.function().args(z.unknown()).returns(z.string().min(1).max(256)),
  durationBand: z
    .object({ p50Ms: z.number().int().min(0), maxMs: z.number().int().min(0) })
    .refine((d) => d.p50Ms <= d.maxMs, { message: "p50Ms must be <= maxMs" }),
  costEnvelope: CostEnvelopeSchema,
  concurrencyClass: z.enum(["light", "standard", "heavy"]),
  visitorEligible: z.boolean(),
  apiExposed: z.boolean(),
  requiredEntitlement: z.string().min(1),
});
