import { describe, expect, it } from "vitest";
import { parseOpenData } from "../src/parse-open-data.js";

describe("parseOpenData", () => {
  it("a taxa document builds family, genus and species with nativity and status", () => {
    const parsed = parseOpenData(JSON.stringify({ taxa: [{ family: "Betulaceae", genus: "Betula", species: "Betula pendula", authority: "Roth", common: "Silver birch", nativity: "native", region: "Europe", status: "LC", source: "IUCN" }] }));
    expect(parsed.problems).toEqual([]);
    expect(parsed.taxa.map((t) => t.ref)).toEqual(["f:Betulaceae", "g:Betula", "s:Betula pendula"]);
    expect(parsed.taxa[2]).toMatchObject({ name: "Betula pendula", authority: "Roth", commonName: "Silver birch", nativity: "native", nativityRegion: "Europe", status: "LC", statusSource: "IUCN" });
  });

  it("an entry without a genus is reported with its index", () => {
    const parsed = parseOpenData(JSON.stringify({ taxa: [{ family: "Betulaceae", species: "Betula pendula" }] }));
    expect(parsed.taxa).toEqual([]);
    expect(parsed.problems).toEqual(["taxa[0]: needs family, genus and species"]);
  });

  it("a photos document builds photo records with the default size", () => {
    const parsed = parseOpenData(JSON.stringify({ photos: [{ taxon: "Betula pendula", url: "https://example.org/b.jpg", width: 800, height: 600, credit: "A. Uthor", licence: "CC-BY-4.0" }] }));
    expect(parsed.problems).toEqual([]);
    expect(parsed.photos).toEqual([{ taxon: "Betula pendula", url: "https://example.org/b.jpg", width: 800, height: 600, bytes: 60000, credit: "A. Uthor", licence: "CC-BY-4.0" }]);
  });

  it("a photo with a non-https url is reported", () => {
    const parsed = parseOpenData(JSON.stringify({ photos: [{ taxon: "Betula pendula", url: "http://example.org/b.jpg", width: 800, height: 600, credit: "A. Uthor", licence: "CC-BY-4.0" }] }));
    expect(parsed.photos).toEqual([]);
    expect(parsed.problems).toEqual(["photos[0]: url is not valid"]);
  });

  it("text that is not JSON is reported", () => {
    expect(parseOpenData("Family: Betulaceae")).toEqual({ taxa: [], rules: [], photos: [], problems: ["open data: not valid JSON"] });
  });

  it("an object with neither list is reported", () => {
    expect(parseOpenData(JSON.stringify({ packs: [] }))).toEqual({ taxa: [], rules: [], photos: [], problems: ["open data: neither taxa nor photos"] });
  });
});
