import { describe, expect, it } from "vitest";
import { ok } from "@fp/kernel";
import { startRun } from "../src/op-start-run.js";
import { clash, refuse } from "../src/common.js";
import { moduleContext } from "./support/context.js";

describe("startRun", () => {
  it("a run starts with the configured budget", async () => {
    const ctx = moduleContext("runs");
    const result = await startRun(ctx, {
      opId: "op-1",
      specimenIds: ["s-1"],
      mode: "prefer_on_device",
    });
    if (result.status !== "ok") throw new Error("expected a run");
    expect(result).toEqual(ok({ runId: result.value.runId, budgetCalls: 30 }));
  });

  it("an empty specimen list is refused", async () => {
    const ctx = moduleContext("runs");
    const result = await startRun(ctx, {
      opId: "op-1",
      specimenIds: [],
      mode: "prefer_on_device",
    });
    expect(result).toEqual(refuse("specimens"));
  });

  it("an open run on the same specimen is a conflict", async () => {
    const ctx = moduleContext("runs");
    const first = await startRun(ctx, {
      opId: "op-1",
      specimenIds: ["s-1"],
      mode: "prefer_on_device",
    });
    if (first.status !== "ok") throw new Error("expected a run");
    const second = await startRun(ctx, {
      opId: "op-2",
      specimenIds: ["s-1", "s-2"],
      mode: "prefer_on_device",
    });
    expect(second).toEqual(clash("a run is open for a specimen"));
  });

  it("a finished run does not block a new one", async () => {
    const ctx = moduleContext("runs");
    const first = await startRun(ctx, {
      opId: "op-1",
      specimenIds: ["s-1"],
      mode: "prefer_on_device",
    });
    if (first.status !== "ok") throw new Error("expected a run");
    const updated = await ctx.db.update(
      "agent_run",
      { id: first.value.runId },
      { finished: true },
    );
    if (updated.status !== "ok") throw new Error("expected an update");
    const second = await startRun(ctx, {
      opId: "op-2",
      specimenIds: ["s-1"],
      mode: "prefer_on_device",
    });
    if (second.status !== "ok") throw new Error("expected a run");
    expect(second.value.runId).not.toBe(first.value.runId);
  });

  it("the same operation id returns the same run", async () => {
    const ctx = moduleContext("runs");
    const input = {
      opId: "op-1",
      specimenIds: ["s-1"],
      mode: "prefer_on_device" as const,
    };
    const first = await startRun(ctx, input);
    const second = await startRun(ctx, input);
    expect(second).toEqual(first);
    const rows = await ctx.db.select("agent_run", {});
    if (rows.status !== "ok") throw new Error("expected rows");
    expect(rows.value).toHaveLength(1);
  });
});
