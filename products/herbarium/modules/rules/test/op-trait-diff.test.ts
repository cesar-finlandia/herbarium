import { describe, expect, it } from "vitest";
import { ok } from "@fp/kernel";
import { traitDiff } from "../src/op-trait-diff.js";
import { moduleContext } from "./support/context.js";

function keysDouble(species: Record<string, { trait: string; value: string; section: string }[]>) {
  const ids = Object.keys(species);
  return {
    operations: {
      browse_tree: async (input: { parentId?: string }) => {
        if (input.parentId === undefined) return ok({ items: [{ id: "f1", names: { name: "Fam" }, facts: { rank: "family", family: "Fam", stats: { photoCount: 0, hasStatus: false } } }], nextCursor: "" });
        if (input.parentId === "f1") return ok({ items: [{ id: "g1", names: { name: "Alpha" }, facts: { rank: "genus", family: "Fam", stats: { photoCount: 0, hasStatus: false } } }], nextCursor: "" });
        return ok({ items: ids.map((id) => ({ id, names: { name: id }, facts: { rank: "species", family: "Fam", stats: { photoCount: 0, hasStatus: false } } })), nextCursor: "" });
      },
      rule_sections: async (input: { taxonId: string }) => {
        const entries = species[input.taxonId] ?? [];
        return ok({ traits: entries.map((entry) => ({ trait: entry.trait, value: entry.value })), cites: entries.map((entry) => ({ packId: "p", section: entry.section, quote: "" })) });
      },
    },
  };
}

const K = keysDouble({
  s1: [
    { trait: "leaf", value: "long", section: "secB" },
    { trait: "colour", value: "white", section: "secA" },
    { trait: "bark", value: "smooth", section: "secC" },
  ],
  s2: [
    { trait: "leaf", value: "short", section: "secB" },
    { trait: "colour", value: "grey", section: "secA" },
  ],
});

describe("trait_diff", () => {
  it("rows are ordered by trait name", async () => {
    const result = await traitDiff(moduleContext("rules", { keys: K }), { aTaxonId: "s1", bTaxonId: "s2" });
    if (result.status !== "ok") throw new Error("expected ok");
    expect(result.value.differing.map((row) => row.trait)).toEqual(["bark", "colour", "leaf"]);
  });

  it("a trait present for only one taxon is a row with an empty value on the other side", async () => {
    const result = await traitDiff(moduleContext("rules", { keys: K }), { aTaxonId: "s1", bTaxonId: "s2" });
    if (result.status !== "ok") throw new Error("expected ok");
    expect(result.value.differing).toContainEqual({ trait: "bark", values: { a: "smooth", b: "" }, section: "secC" });
  });

  it("an unknown taxon is not_found", async () => {
    const result = await traitDiff(moduleContext("rules", { keys: K }), { aTaxonId: "s1", bTaxonId: "nope" });
    expect(result.status).toBe("error");
    if (result.status !== "error") return;
    expect(result.error.code).toBe("rules.not_found");
  });
});
