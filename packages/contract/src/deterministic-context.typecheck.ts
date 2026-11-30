// DP-LL-CONTRACT WU-K3 (LLK-03) — type-level proof that ctx.ai is unreachable from a
// DeterministicCapabilityHandler. Acceptance: removing the @ts-expect-error directive
// makes `pnpm turbo run typecheck --filter=@fp/contract` fail. That is the assertion.
//
// Recorded deviation: the plan names this file
// packages/contract/test/deterministic-context.type-test.ts, but that package's typecheck
// covers src/** only, so the assertion would be vacuous there.
import { ok } from "@fp/kernel";
import type { DeterministicCapabilityHandler } from "./capability.js";

export const deterministicContextProbe: DeterministicCapabilityHandler<
  Record<string, unknown>,
  Record<string, unknown>,
  Record<string, unknown>
> = async (_input, ctx) => {
  // @ts-expect-error — ai is absent from DeterministicProductContext by construction
  void ctx.ai;
  return ok({} as Record<string, unknown>);
};
