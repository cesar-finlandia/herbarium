import { describe, expect, it } from "vitest";
import { provider } from "../src/provider.js";
import { contract } from "../contract/index.js";
import { moduleContext } from "./support/context.js";

const NAMES = ["import_key", "list_packs", "search_taxa", "get_species", "browse_tree", "pack_download_plan", "nativity_and_status", "trait_diagram_data", "rule_sections", "reference_photos"] as const;

describe("provider", () => {
  it("the provider offers exactly the operations of plans up to 03: import_key, list_packs, search_taxa, get_species, browse_tree, pack_download_plan, nativity_and_status, trait_diagram_data, rule_sections, reference_photos", () => {
    expect(Object.keys(provider(moduleContext("keys")).operations).sort()).toEqual([...NAMES].sort());
  });

  it("every operation of the provider returns a Result for the contract's first example", async () => {
    const impl = provider(moduleContext("keys"));
    for (const name of NAMES) {
      const example = contract.operations[name].examples[0];
      const operation = impl.operations[name];
      if (example === undefined || operation === undefined) throw new Error(`missing ${name}`);
      expect(await operation(example.input, moduleContext("keys"))).toHaveProperty("status");
    }
  });
});
