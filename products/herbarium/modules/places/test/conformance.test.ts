import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { formatConformance, runConformance } from "@fp/contract/testkit";
import { contract } from "../contract/index.js";
import { provider } from "../src/provider.js";

async function clearPins(ctx: ModuleContext): Promise<void> {
  const cleared = await ctx.db.delete("pin", {});
  if (cleared.status !== "ok") throw new Error("conformance: clear pin failed");
}

async function seedPin(ctx: ModuleContext, patch: Record<string, unknown>): Promise<void> {
  const made = await ctx.db.insert("pin", {
    specimen_id: "id-1",
    day_log_id: "id-1",
    state: "draft",
    sensitive: false,
    cell: "g1000:4500:2300",
    coarse: false,
    op_id: "op-seed",
    ...patch,
  });
  if (made.status !== "ok") throw new Error("conformance: seed pin failed");
}

describe("places conformance", () => {
  it("the places provider passes its conformance suite", async () => {
    let suiteCtx: ModuleContext | undefined;
    const report = await runConformance(contract, (ctx) => provider(ctx), {
      setup: async (_provider, ctx) => {
        suiteCtx = ctx;
      },
      prepare: async (caseId) => {
        const ctx = suiteCtx;
        if (ctx === undefined) return;
        await clearPins(ctx);
        if (caseId === "places.coarse_point#example:default") {
          await seedPin(ctx, { specimen_id: "id-1", op_id: "op-seed-coarse" });
        }
        if (caseId === "places.pins_for_view#example:default") {
          await seedPin(ctx, { specimen_id: "id-1", op_id: "op-seed-view" });
        }
        if (caseId === "places.area_pack_plan#example:default") {
          await seedPin(ctx, { day_log_id: "id-1", op_id: "op-seed-pack" });
        }
      },
    });
    expect({
      failed: report.failed,
      failures: formatConformance(report).filter((line) => line.startsWith("FAIL")),
      operations: report.operationsCovered,
      errors: report.errorsCovered,
    }).toEqual({ failed: 0, failures: [], operations: 7, errors: 3 });
  });
});
