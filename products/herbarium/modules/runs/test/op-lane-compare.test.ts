import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { ok } from "@fp/kernel";
import { laneCompare } from "../src/op-lane-compare.js";
import { nowIso } from "../src/common.js";
import { moduleContext } from "./support/context.js";

let seedCount = 0;

async function seedTrace(
  ctx: ModuleContext,
  lane: "on_device" | "in_cloud",
  costMicros: number,
  at: string,
): Promise<void> {
  seedCount += 1;
  const made = await ctx.db.insert("trace_event", {
    run_id: "run-1",
    seq: seedCount,
    role: "extractor",
    lane,
    model: "fixture",
    cost_micros: costMicros,
    tokens_in: 10,
    tokens_out: 5,
    sensitive: false,
    output_text: "One leaf, oval.",
    at,
    op_id: `op-trace-${seedCount}`,
  });
  if (made.status !== "ok") throw new Error("expected a trace");
}

describe("laneCompare", () => {
  it("a mix of lanes gives the share and the cloud count", async () => {
    const ctx = moduleContext("runs");
    const at = nowIso();
    await seedTrace(ctx, "on_device", 100, at);
    await seedTrace(ctx, "on_device", 100, at);
    await seedTrace(ctx, "on_device", 100, at);
    await seedTrace(ctx, "in_cloud", 100, at);
    expect(await laneCompare(ctx, {})).toEqual(ok({
      onDeviceShare: 0.75,
      cloudCalls: 1,
      costMicros: 400,
    }));
  });

  it("calls older than the period are left out", async () => {
    const ctx = moduleContext("runs");
    await seedTrace(ctx, "on_device", 100, nowIso());
    await seedTrace(ctx, "in_cloud", 200, "2020-01-01T00:00:00Z");
    expect(await laneCompare(ctx, { days: 1 })).toEqual(ok({
      onDeviceShare: 1,
      cloudCalls: 0,
      costMicros: 100,
    }));
  });

  it("no calls give zeros", async () => {
    const ctx = moduleContext("runs");
    expect(await laneCompare(ctx, {})).toEqual(ok({
      onDeviceShare: 0,
      cloudCalls: 0,
      costMicros: 0,
    }));
  });

  it("the cost is the sum of the calls", async () => {
    const ctx = moduleContext("runs");
    const at = nowIso();
    await seedTrace(ctx, "on_device", 150, at);
    await seedTrace(ctx, "in_cloud", 250, at);
    expect(await laneCompare(ctx, {})).toEqual(ok({
      onDeviceShare: 0.5,
      cloudCalls: 1,
      costMicros: 400,
    }));
  });
});
