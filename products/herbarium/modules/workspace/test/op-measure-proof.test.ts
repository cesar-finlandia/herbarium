import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as runsContract } from "../../runs/contract/index.js";
import { measureProof } from "../src/op-measure-proof.js";
import { moduleContext } from "./support/context.js";

function harness(mode: "ok" | "error" = "ok"): {
  ctx: ReturnType<typeof moduleContext>;
  seen: unknown[];
} {
  const seen: unknown[] = [];
  const runs = createContractDouble(runsContract);
  runs.operations.proof_report = async (input) => {
    seen.push(input);
    if (mode === "error") {
      return err(
        makeError({
          class: "not_found",
          code: "runs.not_found",
          userMessage: "The scenario does not exist.",
          operatorDetail: "runs.not_found: no scenario",
          retryable: false,
        }),
      );
    }
    return ok({ rows: 4, agreement: 0.5, cloudCalls: 1, sensitiveInCloud: 0 });
  };
  return { ctx: moduleContext("workspace", { runs }), seen };
}

describe("measure_proof", () => {
  it("the report of the runs module is returned", async () => {
    const h = harness();
    const out = await measureProof(h.ctx, { scenarioIds: ["sc-1"] });
    expect(out).toEqual({
      status: "ok",
      value: { rows: 4, agreement: 0.5, cloudCalls: 1, sensitiveInCloud: 0 },
    });
    expect(h.seen).toEqual([{ scenarioIds: ["sc-1"] }]);
  });

  it("a runs error is returned unchanged", async () => {
    const h = harness("error");
    const out = await measureProof(h.ctx, { scenarioIds: ["sc-9"] });
    expect(out.status).toBe("error");
    if (out.status !== "error") return;
    expect(out.error.code).toBe("workspace.not_found");
  });
});
