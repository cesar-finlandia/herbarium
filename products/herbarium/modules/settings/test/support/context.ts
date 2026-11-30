import { createInMemoryContext } from "@fp/contract/testkit";
import type { ModuleContext } from "@fp/contract";
import { ok } from "@fp/kernel";

export function moduleContext(
  module: string,
  doubles: Record<string, { operations: Record<string, unknown> }> = {},
  aiResponses: Record<string, unknown> = {},
): ModuleContext {
  const base = createInMemoryContext({
    tenantId: "t-test" as never,
    productId: "herbarium" as never,
    capabilityId: module as never,
    config: {},
    aiResponses: aiResponses as never,
  });
  return {
    ...base,
    module,
    client: ((contract: { module: string }) =>
      doubles[contract.module]?.operations ?? {}) as never,
    publish: async () => ok({ delivered: 0, failed: 0 }),
  } as unknown as ModuleContext;
}
