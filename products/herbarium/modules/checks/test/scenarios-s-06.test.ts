import { describe, expect, it } from "vitest";
import { contract as workspaceContract } from "../../workspace/contract/index.js";
import { TOPOLOGY } from "../../../src/compose.js";
import { makeHost } from "./support/host.js";

const SCENARIO_ID = "S-06";

function scenarioEdges(): [string, string][] {
  const scenario = TOPOLOGY.scenarios.find((entry) => entry.id === SCENARIO_ID);
  if (!scenario) throw new Error(`scenario ${SCENARIO_ID} missing from topology`);
  return scenario.edges.filter(([, target]) => target !== "vocab");
}

let traversed: [string, string][] = [];

describe("checks scenarios S-06", () => {
  it("S-06: The outing sheet and the map of the day (UC-16).", async () => {
    const host = makeHost();
    const web = host.client("web", workspaceContract);
    // Setup mints: the day log the outing runs on, and a specimen to map.
    const minted = await web.start_day_log({
      opId: "op-9",
      name: "label",
      placeName: "label",
      day: "2026-11-24T09:00:00.000Z",
    });
    expect(minted.status).toBe("ok");
    if (minted.status !== "ok") throw new Error("start_day_log setup failed");
    const dayLogId = minted.value.dayLog.id;

    const captured = await web.capture_specimen({
      opId: "op-9",
      dayLogId,
      photos: [{ ref: "label", organ: "leaf", size: { width: 1, height: 1 } }],
      sensitive: false,
      latE5: 1,
      lonE5: 1,
    });
    expect(captured.status).toBe("ok");
    if (captured.status !== "ok") throw new Error("capture_specimen setup failed");

    const outing = await web.manage_outing({ opId: "op-1", dayLogId, targets: ["label"] });
    expect(outing.status).toBe("ok");
    if (outing.status !== "ok") throw new Error("manage_outing failed");

    const mapped = await web.map_records({ dayLogId, zoom: 1 });
    expect(mapped.status).toBe("ok");
    if (mapped.status !== "ok") throw new Error("map_records failed");

    const listed = await web.list_day_logs({ cursor: "cursor-1", limit: 25 });
    expect(listed.status).toBe("ok");
    if (listed.status !== "ok") throw new Error("list_day_logs failed");

    traversed = host.edgesTraversed();
  });

  it("S-06 traverses its 8 edges", () => {
    for (const [from, to] of scenarioEdges()) {
      expect(traversed).toContainEqual([from, to]);
    }
  });
});
