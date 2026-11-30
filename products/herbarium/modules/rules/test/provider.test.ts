import { describe, expect, it } from "vitest";
import { ok } from "@fp/kernel";
import { provider } from "../src/provider.js";
import { contract } from "../contract/index.js";
import { moduleContext } from "./support/context.js";

const NAMES = ["admit_rank", "check", "compose_plate", "explain_issue", "next_separating_trait", "suggestion_check", "trait_diff", "trait_fit", "verify_citation"] as const;

const emptyKeys = {
  operations: {
    browse_tree: async () => ok({ items: [], nextCursor: "" }),
    rule_sections: async () => ok({ traits: [], cites: [] }),
  },
};

describe("provider", () => {
  it("the provider offers exactly the operations of plans up to 02: check, admit_rank, verify_citation, compose_plate, trait_diff, next_separating_trait, explain_issue, trait_fit, suggestion_check", () => {
    expect(Object.keys(provider(moduleContext("rules")).operations).sort()).toEqual([...NAMES].sort());
  });

  it("every operation of the provider returns a Result for the contract's first example", async () => {
    const impl = provider(moduleContext("rules"));
    const ctx = moduleContext("rules", { keys: emptyKeys });
    for (const name of NAMES) {
      const example = contract.operations[name].examples[0];
      const operation = impl.operations[name];
      if (example === undefined || operation === undefined) throw new Error(`missing ${name}`);
      expect(await operation(example.input, ctx)).toHaveProperty("status");
    }
  });
});
