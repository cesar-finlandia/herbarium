import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { readSpecies } from "../src/op-read-species.js";
import { moduleContext } from "./support/context.js";

const page = {
  head: {
    id: "t-1",
    names: { name: "Oak", authority: "L.", commonName: "Oak" },
    facts: { rank: "species", family: "Fagaceae", stats: { photoCount: 1, hasStatus: true } },
  },
  body: { traits: [{ trait: "leaf", value: "oval", unit: "shape" }], similar: ["t-2"], description: "One sentence." },
  credits: ["attribution"],
};
const photos = [{ url: "https://example.com/oak.jpg", size: { width: 1, height: 1 }, credit: { licence: "CC0", attribution: "One sentence." } }];

function harness(mode: "ok" | "missing" = "ok"): { ctx: ReturnType<typeof moduleContext>; seen: unknown[] } {
  const seen: unknown[] = [];
  const keys = createContractDouble(keysContract);
  keys.operations.get_species = async (input) => {
    seen.push({ op: "get_species", input });
    if (mode === "missing") {
      return err(
        makeError({
          class: "not_found",
          code: "keys.not_found",
          userMessage: "Missing.",
          operatorDetail: "keys.not_found: no taxon",
          retryable: false,
        }),
      );
    }
    return ok({ page });
  };
  keys.operations.reference_photos = async (input) => {
    seen.push({ op: "reference_photos", input });
    return ok({ photos });
  };
  keys.operations.trait_diagram_data = async (input) => {
    seen.push({ op: "trait_diagram_data", input });
    return ok({ traits: [], drawing: "leaf" });
  };
  return { ctx: moduleContext("workspace", { keys }), seen };
}

describe("read_species", () => {
  it("a species page has photographs and a drawing kind", async () => {
    const h = harness();
    const out = await readSpecies(h.ctx, { taxonId: "t-1" });
    expect(out).toEqual({ status: "ok", value: { page, photos, drawing: "leaf" } });
    expect(h.seen).toEqual([
      { op: "get_species", input: { taxonId: "t-1" } },
      { op: "reference_photos", input: { taxonId: "t-1", limit: 8 } },
      { op: "trait_diagram_data", input: { taxonId: "t-1" } },
    ]);
  });

  it("an unknown taxon is not_found", async () => {
    const h = harness("missing");
    const out = await readSpecies(h.ctx, { taxonId: "t-9" });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.not_found");
  });
});
