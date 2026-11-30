import { describe, expect, it } from "vitest";
import { TRAIT_HINTS, actorPrompt, extractorPrompt, parseJsonObject, reasonerPrompt } from "../src/prompts.js";

describe("prompts", () => {
  it("the extractor prompt names the photograph reference, the organ and the leaf traits", () => {
    const prompt = extractorPrompt("r-1", "leaf");
    expect(prompt).toContain("photo:r-1");
    expect(prompt).toContain("Organ shown: leaf.");
    for (const attribute of Object.keys(TRAIT_HINTS["leaf"] ?? {})) {
      expect(prompt).toContain(`- leaf.${attribute}:`);
    }
  });

  it("the actor prompt names the trait and the candidates", () => {
    const prompt = actorPrompt("r-1", "leaf", "leaf.margin", ["Oak", "Beech"]);
    expect(prompt).toContain("leaf.margin");
    expect(prompt).toContain("Oak");
    expect(prompt).toContain("Beech");
    expect(prompt).toContain("entire, serrate, lobed");
    expect(prompt).toContain("unseen");
  });

  it("the reasoner prompt lists both candidates' sections", () => {
    const prompt = reasonerPrompt(
      [{ trait: "leaf.margin", value: "serrate" }],
      { name: "Oak", lines: ["[p1:s1] oaks have lobed leaves"] },
      { name: "Beech", lines: ["[p2:s2] beeches have serrate leaves"] },
    );
    expect(prompt).toContain("Candidate A: Oak");
    expect(prompt).toContain("Candidate B: Beech");
    expect(prompt).toContain("[p1:s1] oaks have lobed leaves");
    expect(prompt).toContain("[p2:s2] beeches have serrate leaves");
    expect(prompt).toContain("leaf.margin=serrate");
    expect(prompt).toContain("two different key sections");
    expect(prompt).toContain('"decision"');
  });

  it("parseJsonObject finds an object inside surrounding text", () => {
    expect(parseJsonObject('here is the answer {"traits":[]} done')).toEqual({ traits: [] });
  });

  it("parseJsonObject returns null for text without an object", () => {
    expect(parseJsonObject("no object here")).toBeNull();
  });
});
