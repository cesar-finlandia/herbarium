import { describe, expect, it } from "vitest";
import { ok } from "@fp/kernel";
import { nextSeparatingTrait } from "../src/op-next-separating-trait.js";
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

describe("next_separating_trait", () => {
  it("the trait that splits three candidates into three groups wins over one that splits them into two", async () => {
    const ctx = moduleContext("rules", {
      keys: keysDouble({
        s1: [
          { trait: "leaf", value: "long", section: "secL" },
          { trait: "colour", value: "white", section: "secC" },
        ],
        s2: [
          { trait: "leaf", value: "short", section: "secL" },
          { trait: "colour", value: "white", section: "secC" },
        ],
        s3: [
          { trait: "leaf", value: "round", section: "secL" },
          { trait: "colour", value: "grey", section: "secC" },
        ],
      }),
    });
    expect(await nextSeparatingTrait(ctx, { candidateIds: ["s1", "s2", "s3"] })).toEqual({
      status: "ok",
      value: { trait: "leaf", section: "secL" },
    });
  });

  it("equal scores choose the alphabetically first trait", async () => {
    const ctx = moduleContext("rules", {
      keys: keysDouble({
        s1: [
          { trait: "beta", value: "one", section: "secB" },
          { trait: "alpha", value: "x", section: "secA" },
        ],
        s2: [
          { trait: "beta", value: "two", section: "secB" },
          { trait: "alpha", value: "y", section: "secA" },
        ],
      }),
    });
    expect(await nextSeparatingTrait(ctx, { candidateIds: ["s1", "s2"] })).toEqual({
      status: "ok",
      value: { trait: "alpha", section: "secA" },
    });
  });

  it("candidates with identical rules return an empty object", async () => {
    const ctx = moduleContext("rules", {
      keys: keysDouble({
        s1: [{ trait: "leaf", value: "long", section: "secL" }],
        s2: [{ trait: "leaf", value: "LONG", section: "secL" }],
      }),
    });
    expect(await nextSeparatingTrait(ctx, { candidateIds: ["s1", "s2"] })).toEqual({ status: "ok", value: {} });
  });

  it("fewer than two candidates return an empty object", async () => {
    const ctx = moduleContext("rules", {
      keys: keysDouble({ s1: [{ trait: "leaf", value: "long", section: "secL" }] }),
    });
    expect(await nextSeparatingTrait(ctx, { candidateIds: ["s1"] })).toEqual({ status: "ok", value: {} });
  });
});
