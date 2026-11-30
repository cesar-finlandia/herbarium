import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { ok } from "@fp/kernel";
import { budgetCheck } from "../src/op-budget-check.js";
import { missing } from "../src/common.js";
import { moduleContext } from "./support/context.js";

async function seedRun(
  ctx: ModuleContext,
  over: Record<string, unknown> = {},
): Promise<string> {
  const made = await ctx.db.insert("agent_run", {
    specimen_ids_json: JSON.stringify(["s-1"]),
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
  if (made.status !== "ok") throw new Error("expected a run");
  return made.value.id;
}

describe("budgetCheck", () => {
  it("a new run has its whole budget", async () => {
    const ctx = moduleContext("runs");
    const runId = await seedRun(ctx);
    expect(await budgetCheck(ctx, { runId })).toEqual(ok({ callsLeft: 30, allowed: true }));
  });

  it("a run at its budget is not allowed", async () => {
    const ctx = moduleContext("runs");
    const runId = await seedRun(ctx, { calls: 30, budget_calls: 30 });
    expect(await budgetCheck(ctx, { runId })).toEqual(ok({ callsLeft: 0, allowed: false }));
  });

  it("a finished run is not allowed", async () => {
    const ctx = moduleContext("runs");
    const runId = await seedRun(ctx, { finished: true });
    expect(await budgetCheck(ctx, { runId })).toEqual(ok({ callsLeft: 30, allowed: false }));
  });

  it("an unknown run is not_found", async () => {
    const ctx = moduleContext("runs");
    expect(await budgetCheck(ctx, { runId: "no-such-run" })).toEqual(missing("run"));
  });
});
