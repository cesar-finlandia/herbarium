import { describe, expect, it } from "vitest";
import type { ProviderImpl } from "@fp/contract";
import { formatConformance, runConformance } from "@fp/contract/testkit";
import { ok } from "@fp/kernel";
import { contract } from "../contract/index.js";
import { provider } from "../src/provider.js";

type Head = {
  id: string;
  names: { name: string };
  facts: { rank: "species" | "genus" | "family"; family: string; stats: { photoCount: number; hasStatus: boolean } };
};

function head(id: string, rank: Head["facts"]["rank"], name: string): Head {
  return { id, names: { name }, facts: { rank, family: "Fam", stats: { photoCount: 0, hasStatus: false } } };
}

// One family (id-1) holding one species (id-2): the smallest key the examples of the contract can read.
// The not_found cases of the contract run against an empty key.
let emptyKey = false;

function dependencies(): Record<string, ProviderImpl> {
  const keys: ProviderImpl = {
    operations: {
      browse_tree: async (input: { parentId?: string }) => {
        const items = emptyKey
          ? []
          : input.parentId === undefined
            ? [head("id-1", "family", "Fam")]
            : input.parentId === "id-1"
              ? [head("id-2", "species", "Fam one")]
              : [];
        return ok({ items, nextCursor: "" });
      },
      rule_sections: async () =>
        ok({
          traits: [{ trait: "label", value: "label" }],
          cites: [{ packId: "id-1", section: "label", quote: "label" }],
        }),
    },
  };
  return { keys };
}

describe("rules conformance", () => {
  it("the rules provider passes its conformance suite", async () => {
    const report = await runConformance(contract, (ctx) => provider(ctx), {
      dependencies: dependencies(),
      prepare: async (caseId) => {
        emptyKey = caseId.includes("#error:not_found");
      },
    });
    expect({
      failed: report.failed,
      failures: formatConformance(report).filter((line) => line.startsWith("FAIL")),
    }).toEqual({ failed: 0, failures: [] });
  });
});
