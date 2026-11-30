import { describe, expect, it } from "vitest";
import { err, makeError, ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import { spendSummary } from "../src/op-spend-summary.js";
import { moduleContext } from "./support/context.js";

function run(id: string, startedAt: string, costMicros: number, calls: number): Record<string, unknown> {
  return { id, run: { startedAt, lane: "on_device", outcome: "done" }, tally: { calls, costMicros } };
}

function ago(days: number): string {
  return new Date(Date.now() - days * 86400000).toISOString();
}

function dayOf(startedAt: string): string {
  return `${startedAt.slice(0, 10)}T00:00:00.000Z`;
}

function withRuns(items: Record<string, unknown>[]): Record<string, { operations: Record<string, unknown> }> {
  return { runs: { operations: { list_runs: async () => ok({ items, nextCursor: "" }) } } };
}

function withConfig(ctx: ModuleContext, config: Record<string, unknown>): ModuleContext {
  return { ...ctx, config } as unknown as ModuleContext;
}

describe("spendSummary", () => {
  it("runs of two days give two rows with their sums", async () => {
    const now = ago(0);
    const items = [run("r-1", now, 3, 1), run("r-2", now, 5, 2), run("r-3", ago(1), 10, 4)];
    const ctx = moduleContext("settings", withRuns(items));
    const result = await spendSummary(ctx, {});
    if (result.status !== "ok") throw new Error("expected a summary");
    expect(result.value.rows).toEqual([
      { day: dayOf(now), account: "t-test", spend: { costMicros: 8, calls: 3 } },
      { day: dayOf(ago(1)), account: "t-test", spend: { costMicros: 10, calls: 4 } },
    ]);
  });

  it("runs older than the period are left out", async () => {
    const ctx = moduleContext("settings", withRuns([run("r-old", ago(5), 10, 4), run("r-new", ago(0), 2, 1)]));
    const result = await spendSummary(ctx, { days: 1 });
    if (result.status !== "ok") throw new Error("expected a summary");
    expect(result.value.rows).toHaveLength(1);
  });

  it("today's cost is reported", async () => {
    const ctx = moduleContext("settings", withRuns([run("r-1", ago(0), 6, 2), run("r-2", ago(1), 10, 4)]));
    const result = await spendSummary(ctx, {});
    if (result.status !== "ok") throw new Error("expected a summary");
    expect(result.value.todayMicros).toEqual(6);
  });

  it("the cap in micros is the cap times the configured call price", async () => {
    const ctx = withConfig(moduleContext("settings", withRuns([])), { cloud_call_micros: 7 });
    const result = await spendSummary(ctx, {});
    if (result.status !== "ok") throw new Error("expected a summary");
    expect(result.value.capMicros).toEqual(140);
  });

  it("a runs error is returned unchanged", async () => {
    const failure = err(makeError({
      class: "upstream_unavailable",
      code: "runs.failed",
      userMessage: "Runs are unavailable.",
      operatorDetail: "runs.failed: fixture",
      retryable: false,
    }));
    const ctx = moduleContext("settings", { runs: { operations: { list_runs: async () => failure } } });
    expect(await spendSummary(ctx, {})).toEqual(failure);
  });
});
