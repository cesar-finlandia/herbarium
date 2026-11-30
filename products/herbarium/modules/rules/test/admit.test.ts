import { describe, expect, it } from "vitest";
import { admit } from "../src/admit.js";
import type { KeyIndex } from "../src/key-index.js";

type Rule = { trait: string; value: string; unit: string; packId: string; section: string; quote: string };

function rule(trait: string, value: string, section = "s1"): Rule {
  return { trait, value, unit: "", packId: "p", section, quote: "" };
}

function makeIndex(species: { id: string; name: string; parent: string; family: string; rules: Rule[] }[], genera: { id: string; name: string; parent: string; family: string }[], families: { id: string; name: string }[]): KeyIndex {
  const taxa: KeyIndex["taxa"] = new Map();
  for (const f of families) taxa.set(f.id, { id: f.id, rank: "family", name: f.name, authority: "", commonName: "", family: f.name, parentId: "" });
  for (const g of genera) taxa.set(g.id, { id: g.id, rank: "genus", name: g.name, authority: "", commonName: "", family: g.family, parentId: g.parent });
  for (const s of species) taxa.set(s.id, { id: s.id, rank: "species", name: s.name, authority: "", commonName: "", family: s.family, parentId: s.parent });
  const rules: KeyIndex["rules"] = new Map();
  for (const s of species) rules.set(s.id, s.rules);
  return { taxa, rules };
}

const G = [{ id: "g1", name: "Alpha", parent: "f1", family: "Fam" }, { id: "g2", name: "Beta", parent: "f1", family: "Fam" }, { id: "g3", name: "Gamma", parent: "f2", family: "Oth" }];
const F = [{ id: "f1", name: "Fam" }, { id: "f2", name: "Oth" }];

describe("admit", () => {
  it("one candidate is admitted as a species", () => {
    const index = makeIndex(
      [
        { id: "s1", name: "Alpha one", parent: "g1", family: "Fam", rules: [rule("colour", "white"), rule("leaf", "long")] },
        { id: "s4", name: "Gamma one", parent: "g3", family: "Oth", rules: [rule("colour", "grey"), rule("leaf", "long")] },
      ],
      G, F,
    );
    const result = admit(index, [{ trait: "colour", value: "grey" }, { trait: "leaf", value: "long" }], 1);
    expect(result).toEqual({ rank: "species", taxonId: "s4", candidates: [{ names: { taxonId: "s4", name: "Gamma one", authority: "no authority stated" }, meta: { family: "Oth" }, fit: { agree: 2, total: 2, unseen: [] } }], tie: false });
  });

  it("equal agreement in one genus admits the genus with a tie", () => {
    const index = makeIndex(
      [
        { id: "s1", name: "Alpha one", parent: "g1", family: "Fam", rules: [rule("colour", "white"), rule("leaf", "long")] },
        { id: "s2", name: "Alpha two", parent: "g1", family: "Fam", rules: [rule("colour", "white"), rule("leaf", "short"), rule("bark", "smooth")] },
        { id: "s9", name: "Far away", parent: "g3", family: "Oth", rules: [rule("colour", "grey")] },
      ],
      G, F,
    );
    const result = admit(index, [{ trait: "colour", value: "white" }], 1);
    expect(result.rank).toBe("genus");
    expect(result.taxonId).toBe("g1");
    expect(result.tie).toBe(true);
    expect(result.candidates.map((c) => c.names.taxonId)).toEqual(["s1", "s2"]);
    expect(result.separatingTrait).toBe("bark");
  });

  it("equal agreement across genera of one family admits the family", () => {
    const index = makeIndex(
      [
        { id: "s1", name: "Alpha one", parent: "g1", family: "Fam", rules: [rule("colour", "white")] },
        { id: "s3", name: "Beta one", parent: "g2", family: "Fam", rules: [rule("colour", "white")] },
      ],
      G, F,
    );
    const result = admit(index, [{ trait: "colour", value: "white" }], 1);
    expect(result.rank).toBe("family");
    expect(result.taxonId).toBe("f1");
    expect(result.tie).toBe(true);
  });

  it("equal agreement across families admits nothing", () => {
    const index = makeIndex(
      [
        { id: "s1", name: "Alpha one", parent: "g1", family: "Fam", rules: [rule("leaf", "long")] },
        { id: "s4", name: "Gamma one", parent: "g3", family: "Oth", rules: [rule("leaf", "long")] },
      ],
      G, F,
    );
    const result = admit(index, [{ trait: "leaf", value: "long" }], 1);
    expect(result.rank).toBeUndefined();
    expect(result.taxonId).toBeUndefined();
    expect(result.tie).toBe(true);
    expect(result.candidates.map((c) => c.names.taxonId)).toEqual(["s1", "s4"]);
  });

  it("gapMin 2 treats a one-trait lead as a tie", () => {
    const index = makeIndex(
      [
        { id: "s1", name: "Alpha one", parent: "g1", family: "Fam", rules: [rule("colour", "white"), rule("leaf", "long")] },
        { id: "s4", name: "Gamma one", parent: "g3", family: "Oth", rules: [rule("colour", "white")] },
      ],
      G, F,
    );
    const traits = [{ trait: "colour", value: "white" }, { trait: "leaf", value: "long" }];
    expect(admit(index, traits, 1).rank).toBe("species");
    const result = admit(index, traits, 2);
    expect(result.tie).toBe(true);
    expect(result.rank).toBeUndefined();
  });

  it("no candidate lists the 3 nearest and no rank", () => {
    const index = makeIndex(
      [
        { id: "s1", name: "Alpha one", parent: "g1", family: "Fam", rules: [rule("colour", "red"), rule("leaf", "long")] },
        { id: "s2", name: "Alpha two", parent: "g1", family: "Fam", rules: [rule("colour", "red"), rule("leaf", "long")] },
        { id: "s3", name: "Beta one", parent: "g2", family: "Fam", rules: [rule("colour", "red"), rule("leaf", "long")] },
        { id: "s4", name: "Gamma one", parent: "g3", family: "Oth", rules: [rule("colour", "red"), rule("leaf", "long")] },
      ],
      G, F,
    );
    const result = admit(index, [{ trait: "colour", value: "purple" }], 1);
    expect(result.rank).toBeUndefined();
    expect(result.taxonId).toBeUndefined();
    expect(result.tie).toBe(false);
    expect(result.candidates.map((c) => c.names.taxonId)).toEqual(["s1", "s2", "s3"]);
  });
});
