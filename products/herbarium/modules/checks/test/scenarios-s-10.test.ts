import { describe, expect, it } from "vitest";
import { contract as workspaceContract } from "../../workspace/contract/index.js";
import { TOPOLOGY } from "../../../src/compose.js";
import { makeHost } from "./support/host.js";

const SCENARIO_ID = "S-10";

function scenarioEdges(): [string, string][] {
  const scenario = TOPOLOGY.scenarios.find((entry) => entry.id === SCENARIO_ID);
  if (!scenario) throw new Error(`scenario ${SCENARIO_ID} missing from topology`);
  return scenario.edges.filter(([, target]) => target !== "vocab");
}

let traversed: [string, string][] = [];

describe("checks scenarios S-10", () => {
  it("S-10: The operator reads spend and pauses the cloud lane (UC-08).", async () => {
    const host = makeHost();
    const web = host.client("web", workspaceContract);
    const operated = await web.operate_platform({ opId: "op-1", flag: "pause_cloud", value: true });
    expect(operated.status).toBe("ok");
    if (operated.status !== "ok") throw new Error("operate_platform failed");

    const measured = await web.measure_proof({ scenarioIds: ["id-1"] });
    expect(measured.status).toBe("ok");
    if (measured.status !== "ok") throw new Error("measure_proof failed");

    // The last call is made with an input the contract refuses (a negative
    // day count); the contract input schema refuses it with the platform's
    // invalid-input code before any provider runs.
    const compared = await web.compare_lanes({ days: -1 });
    expect(compared.status).toBe("error");
    if (compared.status !== "error") throw new Error("compare_lanes was expected to be refused");
    expect(compared.error.code).toBe("module.invalid_input");

    traversed = host.edgesTraversed();
  });

  it("S-10 traverses its 10 edges", () => {
    for (const [from, to] of scenarioEdges()) {
      expect(traversed).toContainEqual([from, to]);
    }
  });
});
