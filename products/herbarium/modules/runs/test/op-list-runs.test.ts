import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { ok } from "@fp/kernel";
import { listRuns } from "../src/op-list-runs.js";
import { moduleContext } from "./support/context.js";

async function seedRun(ctx: ModuleContext, startedAt: string): Promise<string> {
  const made = await ctx.db.insert("agent_run", {
    specimen_ids_json: JSON.stringify(["s-1"]),
    mode: "prefer_on_device",
    started_at: startedAt,
    outcome: "rank:taxon-1",
    finished: true,
    calls: 1,
    cost_micros: 100,
    budget_calls: 30,
    first_lane: "on_device",
    op_id: `op-${startedAt}`,
  });
  if (made.status !== "ok") throw new Error("expected a run");
  return made.value.id;
}

describe("listRuns", () => {
  it("runs are listed newest first", async () => {
    const ctx = moduleContext("runs");
    const older = await seedRun(ctx, "2026-11-22T09:00:00Z");
    const newer = await seedRun(ctx, "2026-11-24T09:00:00Z");
    const result = await listRuns(ctx, {});
    expect(result).toEqual(ok({
      items: [
        {
          id: newer,
          run: {
            startedAt: "2026-11-24T09:00:00Z",
            lane: "on_device",
            outcome: "rank:taxon-1",
          },
          tally: { calls: 1, costMicros: 100 },
        },
        {
          id: older,
          run: {
            startedAt: "2026-11-22T09:00:00Z",
            lane: "on_device",
            outcome: "rank:taxon-1",
          },
          tally: { calls: 1, costMicros: 100 },
        },
      ],
      nextCursor: "",
    }));
  });

  it("paging follows the cursor", async () => {
    const ctx = moduleContext("runs");
    const oldest = await seedRun(ctx, "2026-11-22T09:00:00Z");
    const middle = await seedRun(ctx, "2026-11-23T09:00:00Z");
    const newest = await seedRun(ctx, "2026-11-24T09:00:00Z");
    const first = await listRuns(ctx, { limit: 2 });
    if (first.status !== "ok") throw new Error("expected a page");
    expect(first.value.items.map((item) => item.id)).toEqual([newest, middle]);
    expect(first.value.nextCursor).toBe("2");
    const second = await listRuns(ctx, { cursor: first.value.nextCursor, limit: 2 });
    if (second.status !== "ok") throw new Error("expected a page");
    expect(second.value.items.map((item) => item.id)).toEqual([oldest]);
    expect(second.value.nextCursor).toBe("");
  });

  it("an empty account lists nothing", async () => {
    const ctx = moduleContext("runs");
    expect(await listRuns(ctx, {})).toEqual(ok({ items: [], nextCursor: "" }));
  });
});
