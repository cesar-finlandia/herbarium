import { describe, expect, it } from "vitest";
import { contract as workspaceContract } from "../../workspace/contract/index.js";
import { TOPOLOGY } from "../../../src/compose.js";
import { makeHost } from "./support/host.js";

const SCENARIO_ID = "S-05";

function scenarioEdges(): [string, string][] {
  const scenario = TOPOLOGY.scenarios.find((entry) => entry.id === SCENARIO_ID);
  if (!scenario) throw new Error(`scenario ${SCENARIO_ID} missing from topology`);
  return scenario.edges.filter(([, target]) => target !== "vocab");
}

let traversed: [string, string][] = [];

describe("checks scenarios S-05", () => {
  it("S-05: The circle: invite, suggest, validate (UC-15).", async () => {
    const host = makeHost();
    const web = host.client("web", workspaceContract);
    // Setup mints: the day log the records live in and a specimen to discuss.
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
    });
    expect(captured.status).toBe("ok");
    if (captured.status !== "ok") throw new Error("capture_specimen setup failed");
    const specimenId = captured.value.specimen.id;

    const collaborated = await web.collaborate_circle({
      opId: "op-1",
      specimenId,
      action: "comment",
      text: "One sentence.",
      taxonId: "id-1",
    });
    expect(collaborated.status).toBe("ok");
    if (collaborated.status !== "ok") throw new Error("collaborate_circle failed");

    const managed = await web.manage_records({ dayLogId, state: "draft" });
    expect(managed.status).toBe("ok");
    if (managed.status !== "ok") throw new Error("manage_records failed");

    const circled = await web.manage_circle({
      opId: "op-3",
      dayLogId,
      action: "invite",
      email: "invitee@herbarium.test",
      memberId: "id-1",
      invitationId: "id-1",
    });
    expect(circled.status).toBe("ok");
    if (circled.status !== "ok") throw new Error("manage_circle failed");

    const read = await web.read_record({ specimenId });
    expect(read.status).toBe("ok");
    if (read.status !== "ok") throw new Error("read_record failed");

    traversed = host.edgesTraversed();
  });

  it("S-05 traverses its 8 edges", () => {
    for (const [from, to] of scenarioEdges()) {
      expect(traversed).toContainEqual([from, to]);
    }
  });
});
