import { describe, expect, it } from "vitest";
import { ok } from "@fp/kernel";
import { admitRank } from "../src/op-admit-rank.js";
import { moduleContext } from "./support/context.js";

type Head = { id: string; names: { name: string }; facts: { rank: "species" | "genus" | "family"; family: string; stats: { photoCount: number; hasStatus: boolean } } };

function head(id: string, rank: Head["facts"]["rank"], name: string, family: string): Head {
  return { id, names: { name }, facts: { rank, family, stats: { photoCount: 0, hasStatus: false } } };
}

function keysDouble(families: Head[], children: Record<string, Head[]>, rules: Record<string, { trait: string; value: string }[]>) {
  return {
    operations: {
      browse_tree: async (input: { parentId?: string; cursor?: string; limit?: number }) => {
        const all = input.parentId === undefined ? families : (children[input.parentId] ?? []);
        return ok({ items: all, nextCursor: "" });
      },
      rule_sections: async (input: { taxonId: string }) => {
        const traits = rules[input.taxonId] ?? [];
        return ok({ traits, cites: traits.map(() => ({ packId: "p", section: "s1", quote: "" })) });
      },
    },
  };
}

const F1 = head("f1", "family", "Fam", "Fam");
const F2 = head("f2", "family", "Oth", "Oth");
const G1 = head("g1", "genus", "Alpha", "Fam");
const G2 = head("g2", "genus", "Beta", "Fam");
const G3 = head("g3", "genus", "Gamma", "Oth");

describe("admit_rank", () => {
  it("one species left admits the species", async () => {
    const keys = keysDouble([F1, F2], { f1: [G1], f2: [G3], g1: [head("s1", "species", "Alpha one", "Fam")], g3: [head("s4", "species", "Gamma one", "Oth")] }, { s1: [{ trait: "colour", value: "white" }], s4: [{ trait: "colour", value: "grey" }] });
    const result = await admitRank(moduleContext("rules", { keys }), { traits: [{ trait: "colour", value: "grey" }] });
    expect(result).toEqual({
      status: "ok",
      value: {
        rank: "species",
        taxonId: "s4",
        candidates: [{ names: { taxonId: "s4", name: "Gamma one", authority: "no authority stated" }, meta: { family: "Oth" }, fit: { agree: 1, total: 1, unseen: [] } }],
        tie: false,
      },
    });
  });

  it("two species with the same agreement in one genus admit the genus and report a tie", async () => {
    const keys = keysDouble([F1], { f1: [G1], g1: [head("s1", "species", "Alpha one", "Fam"), head("s2", "species", "Alpha two", "Fam")] }, { s1: [{ trait: "colour", value: "white" }], s2: [{ trait: "colour", value: "white" }] });
    const result = await admitRank(moduleContext("rules", { keys }), { traits: [{ trait: "colour", value: "white" }] });
    if (result.status !== "ok") throw new Error("expected ok");
    expect(result.value).toMatchObject({ rank: "genus", taxonId: "g1", tie: true });
    expect(result.value.candidates.map((c) => c.names.taxonId)).toEqual(["s1", "s2"]);
  });

  it("two species in two genera of one family admit the family", async () => {
    const keys = keysDouble([F1], { f1: [G1, G2], g1: [head("s1", "species", "Alpha one", "Fam")], g2: [head("s3", "species", "Beta one", "Fam")] }, { s1: [{ trait: "colour", value: "white" }], s3: [{ trait: "colour", value: "white" }] });
    const result = await admitRank(moduleContext("rules", { keys }), { traits: [{ trait: "colour", value: "white" }] });
    if (result.status !== "ok") throw new Error("expected ok");
    expect(result.value).toMatchObject({ rank: "family", taxonId: "f1", tie: true });
  });

  it("species in two families admit nothing and report a tie", async () => {
    const keys = keysDouble([F1, F2], { f1: [G1], f2: [G3], g1: [head("s1", "species", "Alpha one", "Fam")], g3: [head("s4", "species", "Gamma one", "Oth")] }, { s1: [{ trait: "leaf", value: "long" }], s4: [{ trait: "leaf", value: "long" }] });
    const result = await admitRank(moduleContext("rules", { keys }), { traits: [{ trait: "leaf", value: "long" }] });
    if (result.status !== "ok") throw new Error("expected ok");
    expect(result.value.rank).toBeUndefined();
    expect(result.value.taxonId).toBeUndefined();
    expect(result.value.tie).toBe(true);
  });

  it("a trait that contradicts every species admits nothing and lists the nearest candidates", async () => {
    const keys = keysDouble([F1], { f1: [G1], g1: [head("s1", "species", "Alpha one", "Fam"), head("s2", "species", "Alpha two", "Fam")] }, { s1: [{ trait: "colour", value: "red" }], s2: [{ trait: "colour", value: "red" }, { trait: "leaf", value: "long" }] });
    const result = await admitRank(moduleContext("rules", { keys }), { traits: [{ trait: "colour", value: "purple" }] });
    if (result.status !== "ok") throw new Error("expected ok");
    expect(result.value.rank).toBeUndefined();
    expect(result.value.candidates.map((c) => c.names.taxonId)).toEqual(["s1", "s2"]);
  });

  it("an empty trait list admits nothing and is not a tie", async () => {
    const keys = keysDouble([F1], { f1: [G1], g1: [head("s1", "species", "Alpha one", "Fam")] }, { s1: [{ trait: "colour", value: "red" }] });
    const result = await admitRank(moduleContext("rules", { keys }), { traits: [] });
    expect(result).toEqual({ status: "ok", value: { candidates: [], tie: false } });
  });
});
