import { describe, expect, it } from "vitest";
import { runHead } from "../src/head.js";

describe("runHead", () => {
  it("an open run shows the outcome open and lane on_device", () => {
    expect(runHead({
      id: "id-1",
      started_at: "2026-11-24T09:00:00Z",
      outcome: "",
      finished: false,
      calls: 0,
      cost_micros: 0,
      first_lane: "",
    })).toEqual({
      id: "id-1",
      run: { startedAt: "2026-11-24T09:00:00Z", lane: "on_device", outcome: "open" },
      tally: { calls: 0, costMicros: 0 },
    });
  });

  it("a run whose first call used the cloud shows in_cloud", () => {
    expect(runHead({
      id: "id-1",
      started_at: "2026-11-24T09:00:00Z",
      outcome: "rank:taxon-9",
      finished: true,
      calls: 2,
      cost_micros: 400,
      first_lane: "in_cloud",
    })).toEqual({
      id: "id-1",
      run: {
        startedAt: "2026-11-24T09:00:00Z",
        lane: "in_cloud",
        outcome: "rank:taxon-9",
      },
      tally: { calls: 2, costMicros: 400 },
    });
  });

  it("the tally copies calls and cost", () => {
    expect(runHead({
      id: "id-2",
      started_at: "2026-11-23T09:00:00Z",
      outcome: "rank:taxon-3",
      finished: true,
      calls: 3,
      cost_micros: 450,
      first_lane: "on_device",
    })).toEqual({
      id: "id-2",
      run: {
        startedAt: "2026-11-23T09:00:00Z",
        lane: "on_device",
        outcome: "rank:taxon-3",
      },
      tally: { calls: 3, costMicros: 450 },
    });
  });
});
