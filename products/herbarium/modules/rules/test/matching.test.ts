import { describe, expect, it } from "vitest";
import { fitOf, normalise, valueMatches } from "../src/matching.js";

describe("matching", () => {
  it("a value matches case-insensitively and ignoring extra spaces", () => {
    expect(valueMatches({ value: "  White   Oak " }, { value: "white oak", unit: "" })).toBe(true);
    expect(normalise("  White   Oak ")).toBe("white oak");
    expect(valueMatches({ value: "red" }, { value: "white", unit: "" })).toBe(false);
  });

  it("a number inside a range with the same unit matches and outside does not", () => {
    expect(valueMatches({ value: "5", unit: "cm" }, { value: "3-7", unit: "cm" })).toBe(true);
    expect(valueMatches({ value: "3", unit: "cm" }, { value: "3-7", unit: "cm" })).toBe(true);
    expect(valueMatches({ value: "7", unit: "cm" }, { value: "3-7", unit: "cm" })).toBe(true);
    expect(valueMatches({ value: "8", unit: "cm" }, { value: "3-7", unit: "cm" })).toBe(false);
    expect(valueMatches({ value: "big", unit: "cm" }, { value: "3-7", unit: "cm" })).toBe(false);
  });

  it("a range with a different unit does not match", () => {
    expect(valueMatches({ value: "5", unit: "mm" }, { value: "3-7", unit: "cm" })).toBe(false);
    expect(valueMatches({ value: "5", unit: "" }, { value: "3-7", unit: "cm" })).toBe(true);
    expect(valueMatches({ value: "5", unit: "cm" }, { value: "3-7", unit: "" })).toBe(true);
  });

  it("alternative rules for one trait agree when any matches", () => {
    const fit = fitOf([{ trait: "colour", value: "white" }], [{ trait: "colour", value: "red", unit: "" }, { trait: "colour", value: "white", unit: "" }]);
    expect(fit).toEqual({ agree: 1, total: 1, unseen: [], contradicted: [] });
  });

  it("contradicted and unseen are sorted lists of trait names", () => {
    const fit = fitOf(
      [{ trait: "zeta", value: "x" }, { trait: "alpha", value: "y" }, { trait: "other", value: "z" }],
      [{ trait: "alpha", value: "no", unit: "" }, { trait: "beta", value: "b", unit: "" }, { trait: "zeta", value: "no", unit: "" }],
    );
    expect(fit).toEqual({ agree: 0, total: 3, unseen: ["beta"], contradicted: ["alpha", "zeta"] });
  });
});
