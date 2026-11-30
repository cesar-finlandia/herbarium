import { describe, expect, it } from "vitest";
import { ok } from "@fp/kernel";
import { verifyCitation } from "../src/op-verify-citation.js";
import { moduleContext } from "./support/context.js";

function keysDouble() {
  const families = [{ id: "f1", names: { name: "Fam" }, facts: { rank: "family", family: "Fam", stats: { photoCount: 0, hasStatus: false } } }];
  const genera = [{ id: "g1", names: { name: "Alpha" }, facts: { rank: "genus", family: "Fam", stats: { photoCount: 0, hasStatus: false } } }];
  const species = [{ id: "s1", names: { name: "Alpha one" }, facts: { rank: "species", family: "Fam", stats: { photoCount: 0, hasStatus: false } } }];
  return {
    operations: {
      browse_tree: async (input: { parentId?: string }) => ok({ items: input.parentId === undefined ? families : input.parentId === "f1" ? genera : species, nextCursor: "" }),
      rule_sections: async () => ok({
        traits: [{ trait: "colour", value: "white" }, { trait: "leaf", value: "long" }],
        cites: [
          { packId: "p", section: "secA", quote: "the flower colour is white" },
          { packId: "p", section: "secB", quote: "" },
        ],
      }),
    },
  };
}

describe("verify_citation", () => {
  it("two citations with real sections and quotes are ok", async () => {
    const result = await verifyCitation(moduleContext("rules", { keys: keysDouble() }), {
      claim: "It is white with long leaves.",
      citations: [
        { packId: "p", section: "secA", quote: "flower colour is white" },
        { packId: "p", section: "secB", quote: "leaf = long" },
      ],
    });
    expect(result).toEqual({ status: "ok", value: { ok: true, failures: [] } });
  });

  it("a missing section is reported with its pack and section", async () => {
    const result = await verifyCitation(moduleContext("rules", { keys: keysDouble() }), {
      claim: "It is white.",
      citations: [
        { packId: "p", section: "secA", quote: "flower colour is white" },
        { packId: "p", section: "secZ", quote: "white" },
      ],
    });
    expect(result).toEqual({ status: "ok", value: { ok: false, failures: ["p:secZ: section not found"] } });
  });

  it("a quote that is not in the section is reported", async () => {
    const result = await verifyCitation(moduleContext("rules", { keys: keysDouble() }), {
      claim: "It is purple.",
      citations: [
        { packId: "p", section: "secA", quote: "purple" },
        { packId: "p", section: "secB", quote: "leaf = long" },
      ],
    });
    expect(result).toEqual({ status: "ok", value: { ok: false, failures: ["p:secA: quote not in section"] } });
  });

  it("one citation alone is refused with the two-section message", async () => {
    const result = await verifyCitation(moduleContext("rules", { keys: keysDouble() }), {
      claim: "It is white.",
      citations: [{ packId: "p", section: "secA", quote: "flower colour is white" }],
    });
    expect(result).toEqual({ status: "ok", value: { ok: false, failures: ["needs at least two key sections"] } });
  });

  it("an empty claim is reported", async () => {
    const result = await verifyCitation(moduleContext("rules", { keys: keysDouble() }), {
      claim: "   ",
      citations: [
        { packId: "p", section: "secA", quote: "flower colour is white" },
        { packId: "p", section: "secB", quote: "leaf = long" },
      ],
    });
    expect(result).toEqual({ status: "ok", value: { ok: false, failures: ["claim is empty"] } });
  });
});
