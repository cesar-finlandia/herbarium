import { describe, expect, it } from "vitest";
import { ok } from "@fp/kernel";
import { traitFit } from "../src/op-trait-fit.js";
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
    { trait: "t1", value: "v1", section: "s" },
    { trait: "t2", value: "v2", section: "s" },
    { trait: "t3", value: "v3", section: "s" },
    { trait: "t4", value: "v4", section: "s" },
    { trait: "t5", value: "v5", section: "s" },
    { trait: "t6", value: "v6", section: "s" },
    { trait: "t7", value: "v7", section: "s" },
    { trait: "t8", value: "v8", section: "s" },
  ],
  sEmpty: [],
});

describe("trait_fit", () => {
  it("7 of 8 traits agree is returned with the unseen trait", async () => {
    const ctx = moduleContext("rules", { keys: KEY });
    const traits = ["t1", "t2", "t3", "t4", "t5", "t6", "t7"].map((trait, i) => ({ trait, value: `v${i + 1}` }));
    expect(await traitFit(ctx, { traits, taxonId: "s1" })).toEqual({ status: "ok", value: { agree: 7, total: 8, unseen: ["t8"] } });
  });

  it("a contradicting trait does not count as agreeing", async () => {
    const ctx = moduleContext("rules", { keys: KEY });
    const traits = [
      { trait: "t1", value: "v1" },
      { trait: "t2", value: "wrong" },
    ];
    expect(await traitFit(ctx, { traits, taxonId: "s1" })).toEqual({
      status: "ok",
      value: { agree: 1, total: 8, unseen: ["t3", "t4", "t5", "t6", "t7", "t8"] },
    });
  });

  it("a taxon with no rules returns 0 of 0", async () => {
    const ctx = moduleContext("rules", { keys: KEY });
    expect(await traitFit(ctx, { traits: [{ trait: "t1", value: "v1" }], taxonId: "sEmpty" })).toEqual({
      status: "ok",
      value: { agree: 0, total: 0, unseen: [] },
    });
  });

  it("an unknown taxon is not_found", async () => {
    const ctx = moduleContext("rules", { keys: KEY });
    const result = await traitFit(ctx, { traits: [], taxonId: "nope" });
    expect(result.status).toBe("error");
    if (result.status !== "error") return;
    expect(result.error.code).toBe("rules.not_found");
  });
});
