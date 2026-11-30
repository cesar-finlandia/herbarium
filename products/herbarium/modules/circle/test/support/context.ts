import { createInMemoryContext } from "@fp/contract/testkit";
import type { ModuleContext } from "@fp/contract";
import { ok } from "@fp/kernel";

export function withPrincipal(
  ctx: ModuleContext,
  principalId: string,
  principal?: { name?: string; email?: string; role?: string },
): ModuleContext {
  return {
    ...ctx,
    correlation: { ...ctx.correlation, principalId: principalId as never },
    config: {
      principal_name: principal?.name ?? principalId,
      principal_email: principal?.email ?? "",
      principal_role: principal?.role ?? "none",
    },
  } as unknown as ModuleContext;
}

export function moduleContext(module: string, doubles: Record<string, { operations: Record<string, unknown> }> = {}): ModuleContext {
  const base = createInMemoryContext({ tenantId: "t-test" as never, productId: "herbarium" as never, capabilityId: module as never, config: {}, aiResponses: {} });
  return {
    ...base,
    module,
    client: ((contract: { module: string }) => doubles[contract.module]?.operations ?? {}) as never,
    publish: async () => ok({ delivered: 0, failed: 0 }),
  } as unknown as ModuleContext;
}
