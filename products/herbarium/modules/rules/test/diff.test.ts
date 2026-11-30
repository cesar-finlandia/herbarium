import { describe, expect, it } from "vitest";
import { differingRows } from "../src/diff.js";
import type { KeyIndex } from "../src/key-index.js";

function makeIndex(entries: { id: string; rank: "species" | "genus" | "family"; parent: string; rules: { trait: string; value: string; section: string }[] }[]): KeyIndex {
  const taxa: KeyIndex["taxa"] = new Map();
  const rules: KeyIndex["rules"] = new Map();
  for (const entry of entries) {
    taxa.set(entry.id, { id: entry.id, rank: entry.rank, name: entry.id, authority: "", commonName: "", family: "Fam", parentId: entry.parent });
    rules.set(entry.id, entry.rules.map((rule) => ({ trait: rule.trait, value: rule.value, unit: "", packId: "p", section: rule.section, quote: "" })));
  }
  return { taxa, rules };
}

describe("differingRows", () => {
  it("traits with the same values give no row", () => {
    const index = makeIndex([
      { id: "a", rank: "species", parent: "", rules: [{ trait: "colour", value: "White", section: "s1" }] },
      { id: "b", rank: "species", parent: "", rules: [{ trait: "colour", value: "white", section: "s2" }] },
    ]);
    expect(differingRows(index, "a", "b")).toEqual([]);
  });

  it("a trait with different values gives a row with both sides", () => {
    const index = makeIndex([
      { id: "a", rank: "species", parent: "", rules: [{ trait: "colour", value: "white", section: "s1" }] },
      { id: "b", rank: "species", parent: "", rules: [{ trait: "colour", value: "grey", section: "s2" }] },
    ]);
    expect(differingRows(index, "a", "b")).toEqual([{ trait: "colour", values: { a: "white", b: "grey" }, section: "s1" }]);
  });

  it("a trait of one taxon only gives an empty other side", () => {
    const index = makeIndex([
      { id: "a", rank: "species", parent: "", rules: [{ trait: "bark", value: "smooth", section: "s1" }] },
      { id: "b", rank: "species", parent: "", rules: [] },
    ]);
    expect(differingRows(index, "a", "b")).toEqual([{ trait: "bark", values: { a: "smooth", b: "" }, section: "s1" }]);
    expect(differingRows(index, "b", "a")).toEqual([{ trait: "bark", values: { a: "", b: "smooth" }, section: "s1" }]);
  });

  it("the section comes from the first taxon that has the trait", () => {
    const index = makeIndex([
      { id: "a", rank: "species", parent: "", rules: [] },
      { id: "b", rank: "species", parent: "", rules: [{ trait: "bark", value: "rough", section: "s9" }] },
    ]);
    expect(differingRows(index, "a", "b")).toEqual([{ trait: "bark", values: { a: "", b: "rough" }, section: "s9" }]);
  });
});
