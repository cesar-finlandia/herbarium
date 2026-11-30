// covers: CORE-19, CORE-26
// products/herbarium/test/compose-browser.test.ts: the browser composition root (DP-FOUNDATION).
import { describe, expect, it } from "vitest";
import { ok } from "@fp/kernel";
import type { CapabilityId, ProductId, TenantId } from "@fp/kernel";
import { createContractDouble, createInMemoryContext } from "@fp/contract/testkit";
import { composeBrowser } from "../src/compose.browser.js";
import { contract as circleContract } from "../modules/circle/contract/index.js";
import { contract as recordsContract } from "../modules/records/contract/index.js";

function base() {
  return createInMemoryContext({ tenantId: "tenant_test_01" as TenantId, productId: "product_test_01" as ProductId, capabilityId: "capability_test_01" as CapabilityId, config: {}, aiResponses: {} });
}

describe("composeBrowser", () => {
  it("a remote module is called through the remote function with its operation name", async () => {
    const calls: string[] = [];
    const host = composeBrowser({
      local: {},
      base: base(),
      remote: async (module, operation) => {
        calls.push(`${module}.${operation}`);
        return ok(circleContract.operations.share_scope.examples[0].output);
      },
    });
    expect(host.start().status).toBe("ok");
    const example = circleContract.operations.share_scope.examples[0];
    const answer = await host.client("workspace", circleContract).share_scope(example.input);
    expect(answer.status).toBe("ok");
    expect(calls).toContain("circle.share_scope");
  });

  it("a remote answer that breaks the output schema returns unavailable", async () => {
    const host = composeBrowser({ local: {}, base: base(), remote: async () => ok({ wrong: true }) });
    host.start();
    const example = circleContract.operations.share_scope.examples[0];
    const answer = await host.client("workspace", circleContract).share_scope(example.input);
    expect(answer.status).toBe("error");
    if (answer.status === "error") expect(answer.error.code).toBe("module.unavailable");
  });

  it("a module that cannot run in the browser is refused as local", () => {
    const providers = { circle: () => createContractDouble(circleContract) };
    expect(() => composeBrowser({ local: providers, base: base(), remote: async () => ok({}) })).toThrow(/composeBrowser: circle cannot run in the browser/);
  });

  it("a local module is answered without calling the remote function", async () => {
    let remoteCalls = 0;
    const host = composeBrowser({
      local: { records: () => createContractDouble(recordsContract) },
      base: base(),
      remote: async () => {
        remoteCalls += 1;
        return ok({});
      },
    });
    host.start();
    const example = recordsContract.operations.record_counts.examples[0];
    const answer = await host.client("workspace", recordsContract).record_counts(example.input);
    expect(answer.status).toBe("ok");
    expect(remoteCalls).toBe(0);
  });
});
