import { describe, expect, it } from "vitest";
import { findByScientificName, searchIndex } from "./web-catalog.js";
import type { CatalogIndex } from "./web-catalog.js";
import { compareTraits, parseNaming } from "./web-identify-namer.js";
import { loadFinds, removeFind, saveFind } from "./web-finds.js";

const INDEX: CatalogIndex = {
  version: 1,
  built: "2026-11-30",
  species: [
    { k: 1, s: "Helleborus niger", c: ["Christmas rose"], f: "Ranunculaceae", r: 2, p: 3 },
    { k: 2, s: "Picea abies", c: ["Norway spruce", "kuusi"], f: "Pinaceae", r: 0, p: 4 },
    { k: 3, s: "Picea glauca", c: ["White spruce"], f: "Pinaceae", r: 1, p: 1 },
  ],
};

describe("parseNaming", () => {
  it("reads the object out of a fenced answer", () => {
    const naming = parseNaming('```json\n{"scientific_name":"Picea abies","common_name":"Norway spruce","confidence":0.8,"traits":[{"organ":"Leaf","trait":"type","value":"Needle-like"}]}\n```');
    expect(naming?.scientific).toBe("Picea abies");
    expect(naming?.traits).toEqual([{ organ: "leaf", trait: "type", value: "needle-like" }]);
  });
  it("returns null when there is no object", () => {
    expect(parseNaming("I cannot tell")).toBeNull();
  });
  it("clamps the confidence", () => {
    expect(parseNaming('{"scientific_name":"X y","confidence":4}')?.confidence).toBe(1);
  });
});

describe("compareTraits", () => {
  const rules = [
    { organ: "flower", trait: "colour", value: "white", quote: "white flowers" },
    { organ: "leaf", trait: "shape", value: "ovate", quote: "ovate leaves" },
    { organ: "leaf", trait: "margin", value: "serrate", quote: "serrate margin" },
  ];
  it("sorts rules into agree, differ and unseen", () => {
    const evidence = compareTraits(
      [
        { organ: "flower", trait: "colour", value: "cream" },
        { organ: "leaf", trait: "shape", value: "elliptic" },
      ],
      rules,
    );
    expect(evidence.agree.map((r) => r.trait)).toEqual(["colour"]);
    expect(evidence.differ.map((d) => d.rule.trait)).toEqual(["shape"]);
    expect(evidence.unseen.map((r) => r.trait)).toEqual(["margin"]);
  });
});

describe("catalog lookup", () => {
  it("finds a name with authority or subspecies words", () => {
    expect(findByScientificName(INDEX, "Picea abies subsp. abies")?.k).toBe(2);
    expect(findByScientificName(INDEX, "picea ABIES")?.k).toBe(2);
    expect(findByScientificName(INDEX, "Picea")).toBeNull();
  });
  it("searches common and scientific names, exact first", () => {
    expect(searchIndex(INDEX, "spruce", 5).map((i) => i.k)).toEqual([3, 2]);
    expect(searchIndex(INDEX, "kuusi", 5)[0]?.k).toBe(2);
    expect(searchIndex(INDEX, "picea abies", 5)[0]?.k).toBe(2);
    expect(searchIndex(INDEX, "  ", 5)).toEqual([]);
  });
});

describe("finds", () => {
  function memory(): Pick<Storage, "getItem" | "setItem"> {
    const data = new Map<string, string>();
    return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
  }
  it("keeps the newest first and removes by id", () => {
    const store = memory();
    saveFind({ id: "a", at: "2026-01-01", title: "A", scientific: "A a", key: 1, thumb: "" }, store);
    saveFind({ id: "b", at: "2026-01-02", title: "B", scientific: "B b", key: null, thumb: "" }, store);
    expect(loadFinds(store).map((f) => f.id)).toEqual(["b", "a"]);
    expect(removeFind("b", store).map((f) => f.id)).toEqual(["a"]);
  });
});
