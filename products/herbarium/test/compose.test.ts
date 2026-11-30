// covers: CORE-19
// products/herbarium/test/compose.test.ts: the server composition root (DP-FOUNDATION).
import { describe, expect, it } from "vitest";
import { createContractDouble, createInMemoryContext } from "@fp/contract/testkit";
import type { CapabilityId, ProductId, TenantId } from "@fp/kernel";
import { compose, CONTRACTS } from "../src/compose.js";
import { contract as recordsContract } from "../modules/records/contract/index.js";

function base() {
  return createInMemoryContext({ tenantId: "tenant_test_01" as TenantId, productId: "product_test_01" as ProductId, capabilityId: "capability_test_01" as CapabilityId, config: {}, aiResponses: {} });
}

function doubles() {
  return Object.fromEntries(Object.entries(CONTRACTS).map(([id, contract]) => [id, () => createContractDouble(contract)]));
}

describe("compose", () => {
  it("compose builds a host from a double of every module", async () => {
    const host = compose({ providers: doubles(), base: base() });
    expect(host.start().status).toBe("ok");
    const example = recordsContract.operations.record_counts.examples[0];
    const answer = await host.client("workspace", recordsContract).record_counts(example.input);
    expect(answer.status).toBe("ok");
  });

  it("compose names every module that has no provider", () => {
    const providers = doubles();
    delete providers["records"];
    delete providers["keys"];
    expect(() => compose({ providers, base: base() })).toThrow(/compose: no provider for/);
    try {
      compose({ providers, base: base() });
      expect.unreachable();
    } catch (error) {
      const message = (error as Error).message;
      expect(message).toContain("records");
      expect(message).toContain("keys");
    }
    expect(() => compose({ providers: {}, base: base() })).toThrow(/compose: no provider for .*android.*workspace/);
  });

  it("compose starts the host and reports 12 modules", () => {
    const host = compose({ providers: doubles(), base: base() });
    const started = host.start();
    if (started.status !== "ok") throw new Error(`host did not start: ${started.status}`);
    expect(started.value.modules).toBe(12);
  });
});
