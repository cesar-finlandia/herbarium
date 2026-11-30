import { describe, expect, it } from "vitest";
import { SENTENCES } from "../src/sentences.js";

describe("sentences", () => {
  it("the five rules have the literal sentences", () => {
    expect(SENTENCES).toEqual({
      required_traits: "Some traits the key needs have not been recorded yet.",
      admits_one_key: "The traits do not point to one species yet.",
      verdict_cited: "A cloud verdict must cite at least two sections of the key.",
      confirmation_present: "A record is not complete until the botanist confirms it.",
      provenance_stated: "Every record must say which lane and model produced it.",
    });
  });

  it("no sentence is empty", () => {
    for (const sentence of Object.values(SENTENCES)) expect(sentence.length).toBeGreaterThan(0);
  });
});
