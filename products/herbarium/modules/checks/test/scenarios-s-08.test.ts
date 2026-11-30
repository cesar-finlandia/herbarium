import { describe, expect, it } from "vitest";
import { contract as workspaceContract } from "../../workspace/contract/index.js";
import { TOPOLOGY } from "../../../src/compose.js";
import { makeHost } from "./support/host.js";

const SCENARIO_ID = "S-08";

const KEY_TABLE =
  "Family: Betulaceae\nGenus: Betula\nSpecies: Betula pendula Roth | Silver birch\nleaf.length = 5 cm [morph]\nbark.colour = white [bark]\nSpecies: Betula pubescens Ehrh. | Downy birch\nleaf.length = 5 cm [morph]\nbark.colour = grey [bark]";

function scenarioEdges(): [string, string][] {
  const scenario = TOPOLOGY.scenarios.find((entry) => entry.id === SCENARIO_ID);
  if (!scenario) throw new Error(`scenario ${SCENARIO_ID} missing from topology`);
  return scenario.edges.filter(([, target]) => target !== "vocab");
}

let traversed: [string, string][] = [];

describe("checks scenarios S-08", () => {
  it("S-08: Import a key page and see its attribution (UC-02).", async () => {
    const host = makeHost();
    const web = host.client("web", workspaceContract);
    // Setup mints: the pack the download plan and the flora list read, and
    // the day log whose id the download plan is scoped to.
    const imported = await web.import_key({
      opId: "op-1",
      title: "Nordic key",
      region: "Nordics",
      licence: "CC0-1.0",
      attribution: "By A. Uthor.",
      content: KEY_TABLE,
    });
    expect(imported.status).toBe("ok");
    if (imported.status !== "ok") throw new Error("import_key failed");
    const packId = imported.value.packId;

    const minted = await web.start_day_log({
      opId: "op-2",
      name: "label",
      placeName: "label",
      day: "2026-11-24T09:00:00.000Z",
    });
    expect(minted.status).toBe("ok");
    if (minted.status !== "ok") throw new Error("start_day_log setup failed");
    const dayLogId = minted.value.dayLog.id;

    const downloaded = await web.download_pack({ opId: "op-3", packId, dayLogId });
    expect(downloaded.status).toBe("ok");
    if (downloaded.status !== "ok") throw new Error("download_pack failed");

    const packs = await web.list_flora_packs({});
    expect(packs.status).toBe("ok");
    if (packs.status !== "ok") throw new Error("list_flora_packs failed");

    traversed = host.edgesTraversed();
  });

  it("S-08 traverses its 7 edges", () => {
    for (const [from, to] of scenarioEdges()) {
      expect(traversed).toContainEqual([from, to]);
    }
  });
});
