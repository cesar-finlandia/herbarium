import { describe, expect, it } from "vitest";
import { ok } from "@fp/kernel";
import { suggestionCheck } from "../src/op-suggestion-check.js";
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

const KEY = keysDouble({
  s1: [
    { trait: "leaf", value: "long", section: "secL" },
    { trait: "colour", value: "white", section: "secC" },
  ],
});

describe("suggestion_check", () => {
  it("a species with agreeing traits and no contradiction is admitted", async () => {
    const ctx = moduleContext("rules", { keys: KEY });
    expect(await suggestionCheck(ctx, { traits: [{ trait: "leaf", value: "long" }], taxonId: "s1" })).toEqual({
      status: "ok",
      value: { admitted: true, agree: 1, total: 2 },
    });
  });

  it("one contradicting trait refuses the suggestion", async () => {
    const ctx = moduleContext("rules", { keys: KEY });
    const traits = [
      { trait: "leaf", value: "long" },
      { trait: "colour", value: "black" },
    ];
    expect(await suggestionCheck(ctx, { traits, taxonId: "s1" })).toEqual({
      status: "ok",
      value: { admitted: false, agree: 1, total: 2 },
    });
  });

  it("a species with no agreeing trait is not admitted", async () => {
    const ctx = moduleContext("rules", { keys: KEY });
    expect(await suggestionCheck(ctx, { traits: [{ trait: "bark", value: "rough" }], taxonId: "s1" })).toEqual({
      status: "ok",
      value: { admitted: false, agree: 0, total: 2 },
    });
  });

  it("an unknown taxon is not_found", async () => {
    const ctx = moduleContext("rules", { keys: KEY });
    const result = await suggestionCheck(ctx, { traits: [], taxonId: "nope" });
    expect(result.status).toBe("error");
    if (result.status !== "error") return;
    expect(result.error.code).toBe("rules.not_found");
  });
});
