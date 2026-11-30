import { describe, expect, it } from "vitest";
import { parseChoice, parseChoices, parseNaming, parseVerdict } from "./web-identify-namer.js";

describe("parseNaming with candidates", () => {
  it("reads a list of candidates, most likely first", () => {
    const naming = parseNaming('{"candidates":[{"scientific_name":"Picea abies","common_name":"Norway spruce","confidence":0.75},{"scientific_name":"Picea glauca","common_name":"White spruce","confidence":0.15}],"traits":[]}');
    expect(naming?.candidates.map((c) => c.scientific)).toEqual(["Picea abies", "Picea glauca"]);
    expect(naming?.scientific).toBe("Picea abies");
    expect(naming?.confidence).toBe(0.75);
  });
  it("still reads the single-name shape", () => {
    expect(parseNaming('{"scientific_name":"Helleborus niger","confidence":0.8,"traits":[]}')?.candidates).toHaveLength(1);
  });
  it("an empty list means no plant", () => {
    expect(parseNaming('{"candidates":[],"traits":[]}')?.candidates).toEqual([]);
  });
});

describe("answers of the comparison", () => {
  it("takes the first balanced object even with a stray brace", () => {
    expect(parseChoice('```json {"best":"c","reason":"x"}} ```')).toEqual({ best: "C", reason: "x", certainty: null });
    expect(parseChoice('{"best":"none","reason":"no match"}')?.best).toBe("NONE");
  });
  it("reads the certainty", () => {
    expect(parseChoice('{"best":"A","certainty":"low","reason":"r"}')?.certainty).toBe("low");
    expect(parseChoices('{"choices":["Picea abies","Picea glauca"]}')).toEqual(["Picea abies", "Picea glauca"]);
  });
  it("reads a yes or no verdict", () => {
    expect(parseVerdict('{"same_species":false,"reason":"leaves differ"}')).toEqual({ same: false, reason: "leaves differ" });
    expect(parseVerdict("no idea")).toBeNull();
  });
});
