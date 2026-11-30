import { describe, expect, it } from "vitest";
import { ok } from "@fp/kernel";
import { check } from "../src/op-check.js";
import { SENTENCES } from "../src/sentences.js";
import { moduleContext } from "./support/context.js";

type Head = { id: string; names: { name: string; authority?: string; commonName?: string }; facts: { rank: "species" | "genus" | "family"; family: string; stats: { photoCount: number; hasStatus: boolean } } };

function head(id: string, rank: Head["facts"]["rank"], name: string, family: string): Head {
  return { id, names: { name }, facts: { rank, family, stats: { photoCount: 0, hasStatus: false } } };
}

function keysDouble(families: Head[], children: Record<string, Head[]>, rules: Record<string, { traits: { trait: string; value: string; unit?: string }[]; cites: { packId: string; section: string; quote: string }[] }>) {
  return {
    operations: {
      browse_tree: async (input: { parentId?: string; cursor?: string; limit?: number }) => {
        const all = input.parentId === undefined ? families : (children[input.parentId] ?? []);
        const offset = Number(input.cursor ?? "0");
        const limit = input.limit ?? 100;
        return ok({ items: all.slice(offset, offset + limit), nextCursor: offset + limit < all.length ? String(offset + limit) : "" });
      },
      rule_sections: async (input: { taxonId: string }) => ok(rules[input.taxonId] ?? { traits: [], cites: [] }),
    },
  };
}

const F = head("f1", "family", "Fam", "Fam");
const G = head("g1", "genus", "Alpha", "Fam");
const S1 = head("s1", "species", "Alpha one", "Fam");
const S2 = head("s2", "species", "Alpha two", "Fam");
const K1 = keysDouble(
  [F],
  { f1: [G], g1: [S1, S2] },
  {
    s1: { traits: [{ trait: "colour", value: "white" }, { trait: "leaf", value: "long" }], cites: [{ packId: "p", section: "secA", quote: "" }, { packId: "p", section: "secA", quote: "" }] },
    s2: { traits: [{ trait: "colour", value: "white" }, { trait: "leaf", value: "short" }, { trait: "bark", value: "smooth" }], cites: [{ packId: "p", section: "secA", quote: "" }, { packId: "p", section: "secA", quote: "" }, { packId: "p", section: "secB", quote: "" }] },
  },
);

const K2 = keysDouble(
  [F],
  { f1: [G], g1: [S1, S2] },
  {
    s1: { traits: [{ trait: "colour", value: "white" }, { trait: "leaf", value: "long" }], cites: [{ packId: "p", section: "secA", quote: "" }, { packId: "p", section: "secA", quote: "" }] },
    s2: { traits: [{ trait: "colour", value: "white" }, { trait: "bark", value: "smooth" }], cites: [{ packId: "p", section: "secA", quote: "" }, { packId: "p", section: "secB", quote: "" }] },
  },
);

describe("check", () => {
  it("a specimen whose traits admit one species has no issue", async () => {
    const result = await check(moduleContext("rules", { keys: K1 }), { specimenIds: ["sp1"], traits: [{ trait: "colour", value: "white" }, { trait: "leaf", value: "long" }] });
    expect(result).toEqual({ status: "ok", value: { issues: [], errors: 0, warnings: 0 } });
  });

  it("traits that admit only a genus give an admits_one_key warning with the separating trait as the fix", async () => {
    const result = await check(moduleContext("rules", { keys: K1 }), { specimenIds: ["sp1"], traits: [{ trait: "colour", value: "white" }] });
    expect(result).toEqual({
      status: "ok",
      value: {
        issues: [
          { id: "required_traits:sp1", what: { rule: "required_traits", severity: "warning", message: SENTENCES.required_traits }, where: { specimenIds: ["sp1"], fix: "Observe leaf" } },
          { id: "admits_one_key:sp1", what: { rule: "admits_one_key", severity: "warning", message: SENTENCES.admits_one_key }, where: { specimenIds: ["sp1"], fix: "Observe bark" } },
        ],
        errors: 0,
        warnings: 2,
      },
    });
  });

  it("traits that admit nothing give an admits_one_key error", async () => {
    const result = await check(moduleContext("rules", { keys: K1 }), { specimenIds: ["sp1"], traits: [{ trait: "colour", value: "purple" }, { trait: "leaf", value: "striped" }] });
    if (result.status !== "ok") throw new Error("expected ok");
    expect(result.value.issues).toEqual([
      { id: "admits_one_key:sp1", what: { rule: "admits_one_key", severity: "error", message: SENTENCES.admits_one_key }, where: { specimenIds: ["sp1"], fix: "Nearest key: Alpha one" } },
    ]);
    expect(result.value.errors).toBe(1);
  });

  it("a specimen with none of the required traits gets a required_traits error and one with some gets a warning", async () => {
    const none = await check(moduleContext("rules", { keys: K2 }), { specimenIds: ["sp1"], traits: [{ trait: "leaf", value: "long" }, { trait: "bark", value: "smooth" }] });
    if (none.status !== "ok") throw new Error("expected ok");
    expect(none.value.issues[0]).toEqual({ id: "required_traits:sp1", what: { rule: "required_traits", severity: "error", message: SENTENCES.required_traits }, where: { specimenIds: ["sp1"], fix: "Observe colour" } });
    const some = await check(moduleContext("rules", { keys: K1 }), { specimenIds: ["sp1"], traits: [{ trait: "colour", value: "white" }] });
    if (some.status !== "ok") throw new Error("expected ok");
    expect(some.value.issues[0]?.what.severity).toBe("warning");
  });

  it("the issue id is built from the rule and the specimen ids", async () => {
    const result = await check(moduleContext("rules", { keys: K1 }), { specimenIds: ["a", "b"], traits: [{ trait: "colour", value: "purple" }] });
    if (result.status !== "ok") throw new Error("expected ok");
    expect(result.value.issues[0]?.id).toBe("admits_one_key:a+b");
    expect(result.value.issues[0]?.where.specimenIds).toEqual(["a", "b"]);
  });

  it("errors and warnings count the issues by severity", async () => {
    const result = await check(moduleContext("rules", { keys: K2 }), { specimenIds: ["sp1"], traits: [{ trait: "leaf", value: "long" }, { trait: "bark", value: "smooth" }] });
    if (result.status !== "ok") throw new Error("expected ok");
    expect(result.value).toMatchObject({ errors: 1, warnings: 1 });
  });
});
