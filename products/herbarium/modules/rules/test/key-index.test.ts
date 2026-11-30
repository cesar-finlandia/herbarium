import { describe, expect, it } from "vitest";
import { err, makeError, ok } from "@fp/kernel";
import { effectiveRules, loadKeyIndex } from "../src/key-index.js";
import type { KeyIndex } from "../src/key-index.js";
import { moduleContext } from "./support/context.js";

type Head = { id: string; names: { name: string; authority?: string; commonName?: string }; facts: { rank: "species" | "genus" | "family"; family: string; stats: { photoCount: number; hasStatus: boolean } } };

function head(id: string, rank: Head["facts"]["rank"], name: string, family: string, names: { authority?: string; commonName?: string } = {}, pack?: string): Head {
  return { id, names: { name, ...names }, facts: { rank, family, stats: { photoCount: 0, hasStatus: false } }, ...(pack === undefined ? {} : { pack }) };
}

function rule(trait: string, value: string, packId = "p1", section = "s1", quote = ""): { traits: { trait: string; value: string }[]; cites: { packId: string; section: string; quote: string }[] } {
  return { traits: [{ trait, value }], cites: [{ packId, section, quote }] };
}

function keysDouble(opts: { families: Head[]; children?: Record<string, Head[]>; rules?: Record<string, { traits: { trait: string; value: string }[]; cites: { packId: string; section: string; quote: string }[] }>; failBrowse?: ReturnType<typeof err>; failRulesFor?: string; pageSize?: number; seen?: { browse: unknown[]; rules: unknown[] } }) {
  const children = opts.children ?? {};
  const rules = opts.rules ?? {};
  const seen = opts.seen ?? { browse: [], rules: [] };
  return {
    seen,
    operations: {
      browse_tree: async (input: { packId?: string; parentId?: string; cursor?: string; limit?: number }) => {
        seen.browse.push(input);
        if (opts.failBrowse) return opts.failBrowse;
        const all = input.parentId !== undefined
          ? (children[input.parentId] ?? [])
          : opts.families.filter((f) => input.packId === undefined || (f as { pack?: string }).pack === input.packId);
        const pageSize = opts.pageSize ?? 50;
        const offset = Number(input.cursor ?? "0");
        return ok({ items: all.slice(offset, offset + pageSize), nextCursor: offset + pageSize < all.length ? String(offset + pageSize) : "" });
      },
      rule_sections: async (input: { taxonId: string }) => {
        seen.rules.push(input);
        if (opts.failRulesFor === input.taxonId) return err(makeError({ class: "not_found", code: "keys.not_found", userMessage: "gone", operatorDetail: "gone", retryable: false }));
        return ok(rules[input.taxonId] ?? { traits: [], cites: [] });
      },
    },
  };
}

const F = head("f1", "family", "Betulaceae", "Betulaceae");
const G = head("g1", "genus", "Betula", "Betulaceae");
const S1 = head("s1", "species", "Betula pendula", "Betulaceae", { authority: "Roth", commonName: "Silver birch" });
const S2 = head("s2", "species", "Betula pubescens", "Betulaceae", { authority: "Ehrh." });

describe("key-index", () => {
  it("the walk lists families, genera and species in three levels", async () => {
    const keys = keysDouble({ families: [F], children: { f1: [G], g1: [S1, S2] }, rules: { f1: rule("bark", "smooth"), g1: rule("leaf", "toothed"), s1: rule("colour", "white"), s2: rule("colour", "grey") } });
    const result = await loadKeyIndex(moduleContext("rules", { keys }), []);
    if (result.status !== "ok") throw new Error("expected ok");
    expect(result.value.taxa.size).toBe(4);
    expect(result.value.taxa.get("s1")).toMatchObject({ parentId: "g1", family: "Betulaceae", authority: "Roth", commonName: "Silver birch" });
    expect(result.value.taxa.get("g1")).toMatchObject({ parentId: "f1", authority: "", commonName: "" });
    expect(result.value.taxa.get("f1")).toMatchObject({ parentId: "", family: "Betulaceae" });
    expect(result.value.rules.get("s1")).toEqual([{ trait: "colour", value: "white", unit: "", packId: "p1", section: "s1", quote: "" }]);
  });

  it("a pack filter walks only that pack's families", async () => {
    const fa = head("fa", "family", "Betulaceae", "Betulaceae", {}, "p1");
    const fb = head("fb", "family", "Fagaceae", "Fagaceae", {}, "p2");
    const keys = keysDouble({ families: [fa, fb], children: { fa: [G], fb: [] } });
    const result = await loadKeyIndex(moduleContext("rules", { keys }), ["p1"]);
    if (result.status !== "ok") throw new Error("expected ok");
    expect([...result.value.taxa.keys()].sort()).toEqual(["fa", "g1"]);
    expect(keys.seen.browse[0]).toMatchObject({ packId: "p1" });
  });

  it("paging is followed until the cursor is empty", async () => {
    const families = [head("f1", "family", "A", "A"), head("f2", "family", "B", "B"), head("f3", "family", "C", "C")];
    const keys = keysDouble({ families, pageSize: 1 });
    const result = await loadKeyIndex(moduleContext("rules", { keys }), []);
    if (result.status !== "ok") throw new Error("expected ok");
    expect([...result.value.taxa.keys()].sort()).toEqual(["f1", "f2", "f3"]);
    expect(keys.seen.browse).toHaveLength(3 + 3);
  });

  it("a keys error is returned unchanged", async () => {
    const failure = err(makeError({ class: "internal", code: "keys.boom", userMessage: "boom", operatorDetail: "boom", retryable: false }));
    const keys = keysDouble({ families: [], failBrowse: failure });
    expect(await loadKeyIndex(moduleContext("rules", { keys }), [])).toEqual(failure);
  });

  it("a key with more than 2000 taxa is refused", async () => {
    const families = Array.from({ length: 2050 }, (_, i) => head(`f${i}`, "family", `Fam${i}`, `Fam${i}`));
    const keys = keysDouble({ families, pageSize: 2050 });
    const result = await loadKeyIndex(moduleContext("rules", { keys }), []);
    expect(result.status).toBe("error");
    if (result.status !== "error") return;
    expect(result.error.code).toBe("rules.rejected");
    expect(keys.seen.rules).toHaveLength(0);
  });

  it("effective rules run from species to genus to family without repeats", () => {
    const index: KeyIndex = {
      taxa: new Map([
        ["s", { id: "s", rank: "species", name: "S", authority: "", commonName: "", family: "Fam", parentId: "g" }],
        ["g", { id: "g", rank: "genus", name: "G", authority: "", commonName: "", family: "Fam", parentId: "f" }],
        ["f", { id: "f", rank: "family", name: "Fam", authority: "", commonName: "", family: "Fam", parentId: "" }],
      ]),
      rules: new Map([
        ["s", [{ trait: "colour", value: "red", unit: "", packId: "p", section: "secA", quote: "" }]],
        ["g", [{ trait: "colour", value: "red", unit: "", packId: "p", section: "secA", quote: "" }, { trait: "leaf", value: "long", unit: "", packId: "p", section: "secG", quote: "" }]],
        ["f", [{ trait: "colour", value: "red", unit: "", packId: "p", section: "secF", quote: "" }, { trait: "bark", value: "rough", unit: "", packId: "p", section: "secF", quote: "" }]],
      ]),
    };
    expect(effectiveRules(index, "s")).toEqual([
      { trait: "colour", value: "red", unit: "", packId: "p", section: "secA", quote: "" },
      { trait: "leaf", value: "long", unit: "", packId: "p", section: "secG", quote: "" },
      { trait: "colour", value: "red", unit: "", packId: "p", section: "secF", quote: "" },
      { trait: "bark", value: "rough", unit: "", packId: "p", section: "secF", quote: "" },
    ]);
  });
});
