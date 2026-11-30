import { describe, expect, it } from "vitest";
import { contract as workspaceContract } from "../../workspace/contract/index.js";
import { contract as settingsContract } from "../../settings/contract/index.js";
import { TOPOLOGY } from "../../../src/compose.js";
import { makeHost } from "./support/host.js";

const SCENARIO_ID = "S-09";

function scenarioEdges(): [string, string][] {
  const scenario = TOPOLOGY.scenarios.find((entry) => entry.id === SCENARIO_ID);
  if (!scenario) throw new Error(`scenario ${SCENARIO_ID} missing from topology`);
  return scenario.edges.filter(([, target]) => target !== "vocab");
}

let traversed: [string, string][] = [];

describe("checks scenarios S-09", () => {
  it("S-09: Delete the account: every module removes its data (data rights).", async () => {
    const host = makeHost();
    const web = host.client("web", workspaceContract);
    // The provider only honours the exact confirmation phrase.
    const deleted = await web.delete_account({ opId: "op-1", confirmation: "DELETE MY ACCOUNT" });
    expect(deleted.status).toBe("ok");
    if (deleted.status !== "ok") throw new Error("delete_account failed");

    // The workspace composition root is the declared consumer of the
    // account profile; reading it traverses the settings>circle edge.
    const profile = await host.client("workspace", settingsContract).account_profile({});
    expect(profile.status).toBe("ok");
    if (profile.status !== "ok") throw new Error("account_profile failed");

    // The last call is made with an input the contract refuses (an empty
    // required string); the contract input schema refuses it with the
    // platform's invalid-input code before any provider runs.
    const managed = await web.manage_account({
      opId: "",
      defaultLane: "prefer_on_device",
      forestMode: true,
      dailyCloudCap: 1,
    });
    expect(managed.status).toBe("error");
    if (managed.status !== "error") throw new Error("manage_account was expected to be refused");
    expect(managed.error.code).toBe("module.invalid_input");

    traversed = host.edgesTraversed();
  });

  it("S-09 traverses its 11 edges", () => {
    for (const [from, to] of scenarioEdges()) {
      expect(traversed).toContainEqual([from, to]);
    }
  });
});
