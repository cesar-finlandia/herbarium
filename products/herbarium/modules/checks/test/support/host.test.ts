import { describe, expect, it } from "vitest";
import type { CapabilityId, ProductId, TenantId } from "@fp/kernel";
import { createInMemoryContext } from "@fp/contract/testkit";
import { compose, serverProviders } from "../../../../src/compose.js";
import { makeHost } from "./host.js";

describe("checks host", () => {
  it("makeHost builds a host of twelve modules", () => {
    const host = makeHost();
    const started = host.start();
    expect(started.status).toBe("ok");
    if (started.status !== "ok") return;
    expect(started.value.modules).toBe(12);
  });

  it("makeHost refuses a missing provider with the composition root's message", () => {
    const base = createInMemoryContext({
      tenantId: "t-checks" as TenantId,
      productId: "herbarium" as ProductId,
      capabilityId: "checks" as CapabilityId,
      config: {},
      aiResponses: {},
    });
    const { keys: _omitted, ...providers } = serverProviders;
    expect(() => compose({ providers, base })).toThrow("compose: no provider for keys");
  });
});
