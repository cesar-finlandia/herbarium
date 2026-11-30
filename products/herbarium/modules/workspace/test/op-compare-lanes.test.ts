import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { ok } from "@fp/kernel";
import { contract as runsContract } from "../../runs/contract/index.js";
import { compareLanes } from "../src/op-compare-lanes.js";
import { moduleContext } from "./support/context.js";

const HEAD = {
  id: "run-1",
  run: { startedAt: "2026-11-24T09:00:00.000Z", lane: "on_device" as const, outcome: "open" },
  tally: { calls: 2, costMicros: 0 },
};

function harness(): { ctx: ReturnType<typeof moduleContext>; seen: unknown[] } {
  const seen: unknown[] = [];
  const runs = createContractDouble(runsContract);
  runs.operations.lane_compare = async (input) => {
    seen.push(input);
    return ok({ onDeviceShare: 0.8, cloudCalls: 4, costMicros: 12 });
  };
  runs.operations.list_runs = async () => ok({ items: [HEAD], nextCursor: null });
  return { ctx: moduleContext("workspace", { runs }), seen };
}

describe("compare_lanes", () => {
  it("the lane comparison is returned", async () => {
    const h = harness();
    const out = await compareLanes(h.ctx, {});
    expect(out).toEqual({
      status: "ok",
      value: { onDeviceShare: 0.8, cloudCalls: 4, costMicros: 12, runs: [HEAD] },
    });
  });

  it("days is passed through", async () => {
    const h = harness();
    const out = await compareLanes(h.ctx, { days: 30 });
    expect(out.status).toBe("ok");
    expect(h.seen).toEqual([{ days: 30 }]);
  });
});
