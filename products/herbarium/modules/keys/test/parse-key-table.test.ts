import { describe, expect, it } from "vitest";
import { parseKeyTable, parsePdfPage } from "../src/parse-key-table.js";

const TABLE = [
  "Family: Betulaceae",
  "Genus: Betula",
  "Species: Betula pendula Roth | Silver birch",
  "leaf.length = 5 cm [morph]",
  'bark.colour = white [bark] "peeling bark"',
].join("\n");

describe("parseKeyTable", () => {
  it("a family, a genus, a species and two rules parse into 3 taxa and 2 rules", () => {
    const parsed = parseKeyTable(TABLE);
    expect(parsed.problems).toEqual([]);
    expect(parsed.taxa.map((t) => t.ref)).toEqual(["f:Betulaceae", "g:Betula", "s:Betula pendula"]);
    expect(parsed.taxa[2]).toMatchObject({ rank: "species", name: "Betula pendula", authority: "Roth", commonName: "Silver birch", family: "Betulaceae", parentRef: "g:Betula" });
    expect(parsed.rules).toEqual([
      { taxonRef: "s:Betula pendula", trait: "leaf.length", value: "5", unit: "cm", section: "morph", quote: "" },
      { taxonRef: "s:Betula pendula", trait: "bark.colour", value: "white", unit: "", section: "bark", quote: "peeling bark" },
    ]);
  });

  it("a rule without a section is reported with its line number and skipped", () => {
    const parsed = parseKeyTable("Family: Betulaceae\nGenus: Betula\nleaf.length = 5 cm");
    expect(parsed.rules).toEqual([]);
    expect(parsed.problems).toEqual(["line 3: rule has no section"]);
  });

  it("a species that does not start with its genus is reported", () => {
    const parsed = parseKeyTable("Family: Betulaceae\nGenus: Betula\nSpecies: Alnus glutinosa Gaertn | Alder");
    expect(parsed.taxa.map((t) => t.ref)).toEqual(["f:Betulaceae", "g:Betula"]);
    expect(parsed.problems).toEqual(["line 3: species does not belong to the genus"]);
  });

  it("a duplicate species is reported once and skipped", () => {
    const parsed = parseKeyTable("Family: Betulaceae\nGenus: Betula\nSpecies: Betula pendula Roth | Silver birch\nSpecies: Betula pendula Roth | Silver birch");
    expect(parsed.taxa.filter((t) => t.rank === "species")).toHaveLength(1);
    expect(parsed.problems).toEqual(["line 4: duplicate species Betula pendula"]);
  });

  it("a value with a unit splits into value and unit", () => {
    const parsed = parseKeyTable("Family: Betulaceae\nGenus: Betula\nSpecies: Betula pendula Roth\nleaf.length = 4-7 cm [morph]");
    expect(parsed.rules).toEqual([{ taxonRef: "s:Betula pendula", trait: "leaf.length", value: "4-7", unit: "cm", section: "morph", quote: "" }]);
  });

  it("a PDF page row gives the species, its genus and family and rules with section p<n>", () => {
    const parsed = parsePdfPage("Page 3\nBetulaceae|Betula pendula|Roth|Silver birch|leaf.length=5 cm;bark.colour=white");
    expect(parsed.problems).toEqual([]);
    expect(parsed.taxa.map((t) => t.ref)).toEqual(["f:Betulaceae", "g:Betula", "s:Betula pendula"]);
    expect(parsed.rules).toEqual([
      { taxonRef: "s:Betula pendula", trait: "leaf.length", value: "5", unit: "cm", section: "p3", quote: "Betulaceae|Betula pendula|Roth|Silver birch|leaf.length=5 cm;bark.colour=white" },
      { taxonRef: "s:Betula pendula", trait: "bark.colour", value: "white", unit: "", section: "p3", quote: "Betulaceae|Betula pendula|Roth|Silver birch|leaf.length=5 cm;bark.colour=white" },
    ]);
  });

  it("an unknown line is reported as not understood", () => {
    const parsed = parseKeyTable("Family: Betulaceae\nhello world");
    expect(parsed.problems).toEqual(["line 2: not understood"]);
  });
});
