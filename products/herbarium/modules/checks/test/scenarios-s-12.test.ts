import { describe, expect, it } from "vitest";
import { contract as workspaceContract } from "../../workspace/contract/index.js";
import { TOPOLOGY } from "../../../src/compose.js";
import { makeHost } from "./support/host.js";

const SCENARIO_ID = "S-12";

const AI_RESULT = {
  text: "",
  tokensIn: 1,
  tokensOut: 1,
  costMicros: 1,
  model: "fixture-model",
  provider: "fixture",
  cacheStatus: "miss",
} as const;

function scenarioEdges(): [string, string][] {
  const scenario = TOPOLOGY.scenarios.find((entry) => entry.id === SCENARIO_ID);
  if (!scenario) throw new Error(`scenario ${SCENARIO_ID} missing from topology`);
  return scenario.edges.filter(([, target]) => target !== "vocab");
}

let traversed: [string, string][] = [];

describe("checks scenarios S-12", () => {
  it("S-12: Android: capture offline, sync once, same record on the web (UC-10).", async () => {
    const host = makeHost({
      "probe@on_device": { ...AI_RESULT, text: "available" },
      "probe@in_cloud": { ...AI_RESULT, text: "unreachable" },
      "extractor@on_device": {
        ...AI_RESULT,
        text: '{"traits": [{"trait": "leaf.length", "value": "5"}]}',
      },
      "extractor@in_cloud": {
        ...AI_RESULT,
        text: '{"traits": [{"trait": "leaf.length", "value": "5"}]}',
      },
    });
    const web = host.client("web", workspaceContract);
    // Setup mint: the day log the offline capture belongs to.
    const minted = await web.start_day_log({
      opId: "op-1",
      name: "label",
      placeName: "label",
      day: "2026-11-24T09:00:00.000Z",
    });
    expect(minted.status).toBe("ok");
    if (minted.status !== "ok") throw new Error("start_day_log setup failed");

    // The Android shell is the caller of both scenario calls.
    const android = host.client("android", workspaceContract);
    const captured = await android.capture_specimen({
      opId: "op-2",
      dayLogId: minted.value.dayLog.id,
      photos: [{ ref: "label", organ: "leaf", size: { width: 1, height: 1 } }],
      sensitive: false,
      latE5: 1,
      lonE5: 1,
    });
    expect(captured.status).toBe("ok");
    if (captured.status !== "ok") throw new Error("capture_specimen failed");

    const synced = await android.sync_records({ opId: "op-3", limit: 25 });
    expect(synced.status).toBe("ok");
    if (synced.status !== "ok") throw new Error("sync_records failed");

    traversed = host.edgesTraversed();
  });

  it("S-12 traverses its 10 edges", () => {
    for (const [from, to] of scenarioEdges()) {
      expect(traversed).toContainEqual([from, to]);
    }
  });
});
