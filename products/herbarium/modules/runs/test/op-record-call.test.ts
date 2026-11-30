import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { err, makeError, ok } from "@fp/kernel";
import { recordCall } from "../src/op-record-call.js";
import { clash, refuse, today } from "../src/common.js";
import { moduleContext } from "./support/context.js";

const FIXTURE = {
  text: "One leaf, oval.",
  tokensIn: 20,
  tokensOut: 5,
  costMicros: 200,
  model: "fixture-device",
  provider: "fixture",
  cacheStatus: "bypass",
};

function answersFor(role: string, lane: string): Record<string, unknown> {
  return { [role + "@" + lane]: FIXTURE };
}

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

async function traceRows(ctx: ModuleContext): Promise<Record<string, unknown>[]> {
  const rows = await ctx.db.select("trace_event", {});
  if (rows.status !== "ok") throw new Error("expected rows");
  return rows.value;
}

describe("recordCall", () => {
  it("an on-device call is recorded with its model, tokens and cost", async () => {
    const ctx = moduleContext("runs", {}, answersFor("extractor", "on_device"));
    const runId = await seedRun(ctx);
    const result = await recordCall(ctx, {
      opId: "op-1",
      runId,
      role: "extractor",
      lane: "on_device",
      prompt: "One sentence.",
    });
    if (result.status !== "ok") throw new Error("expected a call");
    const rows = await traceRows(ctx);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      run_id: runId,
      seq: 1,
      role: "extractor",
      lane: "on_device",
      model: "fixture-device",
      cost_micros: 200,
      tokens_in: 20,
      tokens_out: 5,
      sensitive: false,
      output_text: "One leaf, oval.",
      op_id: "op-1",
    });
    const runs = await ctx.db.select("agent_run", { id: runId });
    if (runs.status !== "ok") throw new Error("expected a run row");
    expect(runs.value[0]).toMatchObject({
      calls: 1,
      cost_micros: 200,
      first_lane: "on_device",
    });
  });

  it("the provenance carries the lane, model, cost and call id", async () => {
    const ctx = moduleContext("runs", {}, answersFor("extractor", "on_device"));
    const runId = await seedRun(ctx);
    const result = await recordCall(ctx, {
      opId: "op-1",
      runId,
      role: "extractor",
      lane: "on_device",
      prompt: "One sentence.",
    });
    const rows = await traceRows(ctx);
    if (rows.length !== 1 || rows[0] === undefined) throw new Error("expected one trace");
    expect(result).toEqual(ok({
      text: "One leaf, oval.",
      provenance: {
        via: { lane: "on_device", model: "fixture-device" },
        cost: { costMicros: 200, callId: String(rows[0]["id"]) },
        at: String(rows[0]["at"]),
      },
    }));
  });

  it("a call over the run budget is a conflict and nothing is written", async () => {
    const ctx = moduleContext("runs", {}, answersFor("extractor", "on_device"));
    const runId = await seedRun(ctx, { calls: 1, budget_calls: 1 });
    const result = await recordCall(ctx, {
      opId: "op-1",
      runId,
      role: "extractor",
      lane: "on_device",
      prompt: "One sentence.",
    });
    expect(result).toEqual(clash("run stopped at its budget"));
    expect(await traceRows(ctx)).toHaveLength(0);
  });

  it("the mode only_on_device refuses the cloud lane", async () => {
    const ctx = moduleContext("runs", {}, answersFor("extractor", "in_cloud"));
    const runId = await seedRun(ctx, { mode: "only_on_device" });
    const result = await recordCall(ctx, {
      opId: "op-1",
      runId,
      role: "extractor",
      lane: "in_cloud",
      prompt: "One sentence.",
    });
    expect(result).toEqual(refuse("lane is not allowed by the mode"));
    expect(await traceRows(ctx)).toHaveLength(0);
  });

  it("a sensitive specimen refuses the cloud lane", async () => {
    const ctx = moduleContext("runs", {}, answersFor("extractor", "in_cloud"));
    const runId = await seedRun(ctx, { mode: "prefer_on_device" });
    const result = await recordCall(ctx, {
      opId: "op-1",
      runId,
      role: "extractor",
      lane: "in_cloud",
      prompt: "One sentence.",
      sensitive: true,
    });
    expect(result).toEqual(refuse("a sensitive specimen never uses the cloud"));
    expect(await traceRows(ctx)).toHaveLength(0);
  });

  it("the daily cloud cap refuses the call after the limit", async () => {
    const ctx = moduleContext("runs", {}, answersFor("extractor", "in_cloud"));
    const runId = await seedRun(ctx, { mode: "prefer_in_cloud" });
    await ctx.db.insert("cap_counter", {
      day: today(),
      lane: "in_cloud",
      calls: 20,
      op_id: "op-cap",
    });
    const result = await recordCall(ctx, {
      opId: "op-1",
      runId,
      role: "extractor",
      lane: "in_cloud",
      prompt: "One sentence.",
    });
    expect(result).toEqual(clash("daily cloud cap reached"));
    expect(await traceRows(ctx)).toHaveLength(0);
  });

  it("a model error is returned as the declared error with the model's own message and nothing is recorded", async () => {
    const ctx = moduleContext("runs");
    const runId = await seedRun(ctx);
    const result = await recordCall(ctx, {
      opId: "op-1",
      runId,
      role: "extractor",
      lane: "on_device",
      prompt: "One sentence.",
    });
    expect(result).toEqual(err(makeError({
      class: "upstream_unavailable",
      code: "runs.model_unavailable",
      userMessage: "No fixture for AI role.",
      operatorDetail: "runs.model_unavailable: testkit.ai_role_not_found: createInMemoryContext: no fixture for role=extractor@on_device",
      retryable: true,
    })));
        expect(await traceRows(ctx)).toHaveLength(0);
  });

  it("the same operation id returns the recorded text", async () => {
    const ctx = moduleContext("runs", {}, answersFor("extractor", "on_device"));
    const runId = await seedRun(ctx);
    const input = {
      opId: "op-1",
      runId,
      role: "extractor" as const,
      lane: "on_device" as const,
      prompt: "One sentence.",
    };
    const first = await recordCall(ctx, input);
    const second = await recordCall(ctx, input);
    expect(second).toEqual(first);
    expect(await traceRows(ctx)).toHaveLength(1);
  });
});
