import { describe, expect, it } from "vitest";
import { ok } from "@fp/kernel";
import { composePlate } from "../src/op-compose-plate.js";
import { moduleContext } from "./support/context.js";

type Head = { id: string; names: { name: string }; facts: { rank: "species" | "genus" | "family"; family: string; stats: { photoCount: number; hasStatus: boolean } } };

function head(id: string, rank: Head["facts"]["rank"], name: string): Head {
  return { id, names: { name }, facts: { rank, family: "Fam", stats: { photoCount: 0, hasStatus: false } } };
}

function keysDouble(species: Record<string, { trait: string; value: string; section: string; quote: string }[]>) {
  const ids = Object.keys(species);
  return {
    operations: {
      browse_tree: async (input: { parentId?: string }) => {
        if (input.parentId === undefined) return ok({ items: [head("f1", "family", "Fam")], nextCursor: "" });
        if (input.parentId === "f1") return ok({ items: [head("g1", "genus", "Alpha")], nextCursor: "" });
        return ok({ items: ids.map((id) => head(id, "species", id)), nextCursor: "" });
      },
      rule_sections: async (input: { taxonId: string }) => {
        const entries = species[input.taxonId] ?? [];
        return ok({ traits: entries.map((entry) => ({ trait: entry.trait, value: entry.value })), cites: entries.map((entry) => ({ packId: "p", section: entry.section, quote: entry.quote })) });
      },
    },
  };
}

const K = keysDouble({
  s1: [
    { trait: "colour", value: "white", section: "secA", quote: "white flower" },
    { trait: "leaf", value: "long", section: "secB", quote: "" },
  ],
  s2: [
    { trait: "colour", value: "grey", section: "secA", quote: "grey flower" },
    { trait: "leaf", value: "short", section: "secB", quote: "" },
  ],
});

describe("compose_plate", () => {
  it("two species that differ in two traits give two rows with both values and a section", async () => {
    const result = await composePlate(moduleContext("rules", { keys: K }), { traits: [], aTaxonId: "s1", bTaxonId: "s2" });
    expect(result).toEqual({
      status: "ok",
      value: {
        differing: [
          { trait: "colour", values: { a: "white", b: "grey" }, section: "secA" },
          { trait: "leaf", values: { a: "long", b: "short" }, section: "secB" },
        ],
        citations: [
          { packId: "p", section: "secA", quote: "white flower" },
          { packId: "p", section: "secB", quote: "" },
        ],
      },
    });
  });

  it("rows for traits the specimen has come before the others", async () => {
    const keys = keysDouble({
      s1: [
        { trait: "colour", value: "white", section: "secA", quote: "" },
        { trait: "leaf", value: "long", section: "secB", quote: "" },
        { trait: "bark", value: "smooth", section: "secC", quote: "" },
      ],
      s2: [
        { trait: "colour", value: "grey", section: "secA", quote: "" },
        { trait: "leaf", value: "short", section: "secB", quote: "" },
      ],
    });
    const result = await composePlate(moduleContext("rules", { keys }), { traits: [{ trait: "leaf", value: "oval" }], aTaxonId: "s1", bTaxonId: "s2" });
    if (result.status !== "ok") throw new Error("expected ok");
    expect(result.value.differing.map((row) => row.trait)).toEqual(["leaf", "bark", "colour"]);
  });

  it("identical rules give no row and no citation", async () => {
    const keys = keysDouble({
      s1: [{ trait: "colour", value: "white", section: "secA", quote: "" }],
      s2: [{ trait: "colour", value: "White", section: "secA", quote: "" }],
    });
    expect(await composePlate(moduleContext("rules", { keys }), { traits: [], aTaxonId: "s1", bTaxonId: "s2" })).toEqual({ status: "ok", value: { differing: [], citations: [] } });
  });

  it("an unknown taxon is not_found", async () => {
    const result = await composePlate(moduleContext("rules", { keys: K }), { traits: [], aTaxonId: "s1", bTaxonId: "nope" });
    expect(result.status).toBe("error");
    if (result.status !== "error") return;
    expect(result.error.code).toBe("rules.not_found");
  });
});
