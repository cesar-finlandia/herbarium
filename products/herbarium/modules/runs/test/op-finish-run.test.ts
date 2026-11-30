import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { ok } from "@fp/kernel";
import { finishRun } from "../src/op-finish-run.js";
import { missing, refuse } from "../src/common.js";
import { moduleContext } from "./support/context.js";

async function seedRun(
  ctx: ModuleContext,
  over: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  const made = await ctx.db.insert("agent_run", {
    specimen_ids_json: JSON.stringify(["s-1"]),
    mode: "prefer_on_device",
    started_at: "2026-11-24T09:00:00Z",
    outcome: "",
    finished: false,
    calls: 2,
    cost_micros: 400,
    budget_calls: 30,
    first_lane: "on_device",
    op_id: "op-seed",
    ...over,
  });
  if (made.status !== "ok") throw new Error("expected a run");
  const rows = await ctx.db.select("agent_run", { id: made.value.id });
  if (rows.status !== "ok" || rows.value[0] === undefined) throw new Error("expected a row");
  return rows.value[0];
}

describe("finishRun", () => {
  it("a run is finished with its outcome and tally", async () => {
    const ctx = moduleContext("runs");
    const row = await seedRun(ctx);
    const result = await finishRun(ctx, {
      opId: "op-1",
      runId: String(row["id"]),
      outcome: "rank:taxon-9",
    });
    expect(result).toEqual(ok({
      run: {
        id: String(row["id"]),
        run: {
          startedAt: "2026-11-24T09:00:00Z",
          lane: "on_device",
          outcome: "rank:taxon-9",
        },
        tally: { calls: 2, costMicros: 400 },
      },
    }));
    const rows = await ctx.db.select("agent_run", { id: String(row["id"]) });
    if (rows.status !== "ok") throw new Error("expected rows");
    expect(rows.value[0]).toMatchObject({ finished: true, outcome: "rank:taxon-9" });
  });

  it("an empty outcome is refused", async () => {
    const ctx = moduleContext("runs");
    const row = await seedRun(ctx);
    const result = await finishRun(ctx, {
      opId: "op-1",
      runId: String(row["id"]),
      outcome: "   ",
    });
    expect(result).toEqual(refuse("outcome"));
  });

  it("finishing twice with the same outcome is harmless", async () => {
    const ctx = moduleContext("runs");
    const row = await seedRun(ctx);
    const input = {
      opId: "op-1",
      runId: String(row["id"]),
      outcome: "rank:taxon-9",
    };
    const first = await finishRun(ctx, input);
    const second = await finishRun(ctx, input);
    expect(second).toEqual(first);
    if (first.status !== "ok") throw new Error("expected a finished run");
    expect(first.value.run.run.outcome).toBe("rank:taxon-9");
  });

  it("finishing with another outcome is refused", async () => {
    const ctx = moduleContext("runs");
    const row = await seedRun(ctx, { finished: true, outcome: "rank:taxon-1" });
    const result = await finishRun(ctx, {
      opId: "op-2",
      runId: String(row["id"]),
      outcome: "rank:taxon-9",
    });
    expect(result).toEqual(refuse("run already finished"));
  });

  it("an unknown run is not_found", async () => {
    const ctx = moduleContext("runs");
    const result = await finishRun(ctx, {
      opId: "op-1",
      runId: "no-such-run",
      outcome: "rank:taxon-9",
    });
    expect(result).toEqual(missing("run"));
  });
});
