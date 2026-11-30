import { describe, expect, it } from "vitest";
import { contract } from "../contract/index.js";
import { provider } from "../src/provider.js";
import { moduleContext } from "./support/context.js";

const EXPECTED = [
  "area_pack_plan",
  "cluster_pins",
  "coarse_point",
  "pins_for_view",
  "place_specimen",
  "sensitive_policy",
  "strip_exif_rules",
];

describe("provider", () => {
  it("the provider offers exactly the operations of plans up to 01: strip_exif_rules, coarse_point, pins_for_view, cluster_pins, area_pack_plan, sensitive_policy, place_specimen", () => {
    const operations = provider(moduleContext("places")).operations;
    expect(Object.keys(operations).sort()).toEqual(EXPECTED);
  });

  it("every operation of the provider returns a Result for the contract's first example", async () => {
    const ctx = moduleContext("places");
    const operations = provider(ctx).operations;
    for (const name of EXPECTED) {
      const handler = operations[name];
      expect(handler).toBeDefined();
      if (handler === undefined) continue;
      const spec = contract.operations[name as keyof typeof contract.operations];
      const result = await handler(structuredClone(spec.examples[0]?.input), ctx);
      expect(result).toHaveProperty("status");
    }
  });
});
