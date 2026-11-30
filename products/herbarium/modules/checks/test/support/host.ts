import type { ModuleHost } from "@fp/contract";
import type { CapabilityId, PrincipalId, ProductId, TenantId } from "@fp/kernel";
import { createInMemoryContext, type FixtureAiResponses } from "@fp/contract/testkit";
import { compose, serverProviders } from "../../../../src/compose.js";

export function makeHost(aiResponses?: Record<string, unknown>): ModuleHost {
  const base = createInMemoryContext({
    tenantId: "t-checks" as TenantId,
    productId: "herbarium" as ProductId,
    capabilityId: "checks" as CapabilityId,
    config: {},
    aiResponses: (aiResponses ?? {}) as FixtureAiResponses,
  });
  const signedIn = {
    ...base,
    correlation: { ...base.correlation, principalId: "principal-checks" as PrincipalId },
  };
  return compose({ providers: serverProviders, base: signedIn });
}
