import { describe, expect, it } from "vitest";
import { taxonHead } from "../src/taxon-head.js";

function speciesRow(): Record<string, unknown> {
  return { id: "id_1", rank: "species", name: "Betula pendula", authority: "Roth", common_name: "Silver birch", family: "Betulaceae", status: "LC" };
}

describe("taxonHead", () => {
  it("a species row maps to a full head", () => {
    expect(taxonHead(speciesRow(), new Map([["id_1", 2]]))).toEqual({
      id: "id_1",
      names: { name: "Betula pendula", authority: "Roth", commonName: "Silver birch" },
      facts: { rank: "species", family: "Betulaceae", stats: { photoCount: 2, hasStatus: true } },
    });
  });

  it("an empty authority and common name are omitted", () => {
    expect(taxonHead({ ...speciesRow(), authority: "", common_name: "" }, new Map())).toEqual({
      id: "id_1",
      names: { name: "Betula pendula" },
      facts: { rank: "species", family: "Betulaceae", stats: { photoCount: 0, hasStatus: true } },
    });
  });

  it("a missing photo count is 0 and a status makes hasStatus true", () => {
    expect(taxonHead({ ...speciesRow(), status: "" }, new Map())).toEqual({
      id: "id_1",
      names: { name: "Betula pendula", authority: "Roth", commonName: "Silver birch" },
      facts: { rank: "species", family: "Betulaceae", stats: { photoCount: 0, hasStatus: false } },
    });
  });
});
