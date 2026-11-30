import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { ok } from "@fp/kernel";
import { proofReport } from "../src/op-proof-report.js";
import { moduleContext } from "./support/context.js";

let seedCount = 0;

async function seedRun(
  ctx: ModuleContext,
  specimenIds: string[],
  outcome: string,
  finished = true,
): Promise<string> {
  seedCount += 1;
  const made = await ctx.db.insert("agent_run", {
    specimen_ids_json: JSON.stringify(specimenIds),
    mode: "prefer_on_device",
    started_at: "2026-11-24T09:00:00Z",
    outcome,
    finished,
    calls: 1,
    cost_micros: 100,
    budget_calls: 30,
    first_lane: "on_device",
    op_id: `op-seed-${seedCount}`,
  });
  if (made.status !== "ok") throw new Error("expected a run");
  return made.value.id;
}

async function seedTrace(
  ctx: ModuleContext,
  runId: string,
  lane: "on_device" | "in_cloud",
  sensitive: boolean,
): Promise<void> {
  const made = await ctx.db.insert("trace_event", {
    run_id: runId,
    seq: 1,
    role: "extractor",
    lane,
    model: "fixture",
    cost_micros: 100,
    tokens_in: 10,
    tokens_out: 5,
    sensitive,
    output_text: "One leaf, oval.",
    at: "2026-11-24T09:00:00Z",
    op_id: `op-trace-${runId}-${lane}-${sensitive}`,
  });
  if (made.status !== "ok") throw new Error("expected a trace");
}

describe("proofReport", () => {
  it("three runs agreeing on a scenario give agreement 1", async () => {
    const ctx = moduleContext("runs");
    await seedRun(ctx, ["s-1"], "Rank:Taxon-1");
    await seedRun(ctx, ["s-1"], "rank:taxon-1");
    await seedRun(ctx, ["s-1"], "  RANK:taxon-1 ");
    expect(await proofReport(ctx, { scenarioIds: ["s-1"] })).toEqual(ok({
      rows: 3,
      agreement: 1,
      cloudCalls: 0,
      sensitiveInCloud: 0,
    }));
  });

  it("one disagreeing run among three scenarios gives 0.67", async () => {
    const ctx = moduleContext("runs");
    await seedRun(ctx, ["s-1"], "rank:taxon-1");
    await seedRun(ctx, ["s-1"], "rank:taxon-1");
    await seedRun(ctx, ["s-2"], "rank:taxon-2");
    await seedRun(ctx, ["s-2"], "rank:taxon-2");
    await seedRun(ctx, ["s-3"], "rank:taxon-3");
    await seedRun(ctx, ["s-3"], "rank:taxon-9");
    expect(await proofReport(ctx, { scenarioIds: ["s-1", "s-2", "s-3"] })).toEqual(ok({
      rows: 6,
      agreement: 0.67,
      cloudCalls: 0,
      sensitiveInCloud: 0,
    }));
  });

  it("only finished runs count", async () => {
    const ctx = moduleContext("runs");
    await seedRun(ctx, ["s-1"], "rank:taxon-1");
    await seedRun(ctx, ["s-1"], "rank:taxon-1", false);
    expect(await proofReport(ctx, { scenarioIds: ["s-1"] })).toEqual(ok({
      rows: 1,
      agreement: 0,
      cloudCalls: 0,
      sensitiveInCloud: 0,
    }));
  });

  it("cloud calls are counted from the trace", async () => {
    const ctx = moduleContext("runs");
    const runId = await seedRun(ctx, ["s-1"], "rank:taxon-1");
    await seedTrace(ctx, runId, "in_cloud", false);
    await seedTrace(ctx, runId, "in_cloud", false);
    await seedTrace(ctx, runId, "on_device", false);
    expect(await proofReport(ctx, { scenarioIds: ["s-1"] })).toEqual(ok({
      rows: 1,
      agreement: 0,
      cloudCalls: 2,
      sensitiveInCloud: 0,
    }));
  });

  it("a sensitive cloud call in the trace is counted", async () => {
    const ctx = moduleContext("runs");
    const runId = await seedRun(ctx, ["s-1"], "rank:taxon-1");
    await seedTrace(ctx, runId, "in_cloud", true);
    expect(await proofReport(ctx, { scenarioIds: ["s-1"] })).toEqual(ok({
      rows: 1,
      agreement: 0,
      cloudCalls: 1,
      sensitiveInCloud: 1,
    }));
  });

  it("no runs give zero rows and zero agreement", async () => {
    const ctx = moduleContext("runs");
    expect(await proofReport(ctx, { scenarioIds: ["s-1"] })).toEqual(ok({
      rows: 0,
      agreement: 0,
      cloudCalls: 0,
      sensitiveInCloud: 0,
    }));
  });
});
