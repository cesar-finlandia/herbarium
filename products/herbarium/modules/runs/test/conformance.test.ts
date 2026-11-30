import { describe, expect, it } from "vitest";
import type { AiCallResult, ModuleContext } from "@fp/contract";
import { formatConformance, runConformance } from "@fp/contract/testkit";
import { contract } from "../contract/index.js";
import { provider } from "../src/provider.js";

const ENTITIES = ["agent_run", "trace_event", "cap_counter", "cost_ledger"];

function aiAnswer(text: string): AiCallResult {
  return {
    text,
    tokensIn: 1,
    tokensOut: 1,
    costMicros: 1,
    model: "fixture",
    provider: "fixture",
    cacheStatus: "bypass",
  };
}

async function seedRun(ctx: ModuleContext, over: Record<string, unknown> = {}): Promise<void> {
  const made = await ctx.db.insert("agent_run", {
    specimen_ids_json: JSON.stringify(["id-1"]),
    mode: "prefer_on_device",
    started_at: "2026-11-24T09:00:00Z",
    outcome: "",
    finished: false,
    calls: 0,
    cost_micros: 0,
    budget_calls: 30,
    first_lane: "",
    op_id: "op-seed",
    ...over,
  });
  if (made.status !== "ok") throw new Error("seed agent_run failed");
  await ctx.db.update("agent_run", { id: made.value.id }, { id: "id-1" });
}

describe("runs conformance", () => {
  it("the runs provider passes its conformance suite", async () => {
    let suiteCtx: ModuleContext | undefined;
    const report = await runConformance(contract, (ctx) => provider(ctx), {
      aiResponses: {
        "extractor@on_device": aiAnswer("One leaf, oval."),
        "probe@on_device": aiAnswer("available"),
        "probe@in_cloud": aiAnswer("reachable"),
      },
      setup: async (_provider, ctx) => {
        suiteCtx = ctx;
      },
      prepare: async (caseId) => {
        const ctx = suiteCtx;
        if (ctx === undefined) return;
        for (const entity of ENTITIES) await ctx.db.delete(entity, {});
        if (caseId === "runs.start_run#error:conflict") {
          await seedRun(ctx, { op_id: "op-other" });
        }
        if (caseId === "runs.record_call#example:default" || caseId === "runs.record_call#error:model_unavailable") await seedRun(ctx);
        if (caseId === "runs.record_call#error:conflict") {
          await seedRun(ctx, { calls: 30, budget_calls: 30 });
        }
        if (caseId === "runs.budget_check#example:default") {
          await seedRun(ctx, { calls: 5 });
        }
        if (caseId === "runs.finish_run#example:default") await seedRun(ctx);
        if (caseId === "runs.finish_run#error:rejected") {
          await seedRun(ctx, { finished: true, outcome: "other" });
        }
      },
    });
    expect({
      failed: report.failed,
      failures: formatConformance(report).filter((line) => line.startsWith("FAIL")),
      operations: report.operationsCovered,
      errors: report.errorsCovered,
    }).toEqual({ failed: 0, failures: [], operations: 10, errors: 8 });
  });
});
