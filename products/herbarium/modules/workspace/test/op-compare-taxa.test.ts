import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as rulesContract } from "../../rules/contract/index.js";
import { compareTaxa } from "../src/op-compare-taxa.js";
import { moduleContext } from "./support/context.js";

const traits = [{ trait: "leaf", value: "oval", unit: "shape" }];
const plate = {
  differing: [{ trait: "leaf", values: { a: "oval", b: "round" }, section: "Leaves" }],
  citations: [{ packId: "p-1", section: "Leaves", quote: "One sentence." }],
};

function harness(mode: "ok" | "missing" = "ok"): ReturnType<typeof moduleContext> {
  const rules = createContractDouble(rulesContract);
  rules.operations.compose_plate = async () => {
    if (mode === "missing") {
      return err(
        makeError({
          class: "not_found",
          code: "rules.not_found",
          userMessage: "Missing.",
          operatorDetail: "rules.not_found: no taxon",
          retryable: false,
        }),
      );
    }
    return ok(plate);
  };
  return moduleContext("workspace", { rules });
}

describe("compare_taxa", () => {
  it("a plate of two taxa is returned", async () => {
    const out = await compareTaxa(harness(), { traits, aTaxonId: "t-1", bTaxonId: "t-2" });
    expect(out).toEqual({ status: "ok", value: plate });
  });

  it("an unknown taxon is not_found", async () => {
    const out = await compareTaxa(harness("missing"), { traits, aTaxonId: "t-1", bTaxonId: "t-9" });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.not_found");
  });
});
