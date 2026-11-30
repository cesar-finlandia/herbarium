import { describe, expect, it } from "vitest";
import { contract as workspaceContract } from "../../workspace/contract/index.js";
import { TOPOLOGY } from "../../../src/compose.js";
import { makeHost } from "./support/host.js";

const SCENARIO_ID = "S-11";

const KEY_TABLE =
  "Family: Betulaceae\nGenus: Betula\nSpecies: Betula pendula Roth | Silver birch\nleaf.length = 5 cm [morph]\nbark.colour = white [bark]\nSpecies: Betula pubescens Ehrh. | Downy birch\nleaf.length = 5 cm [morph]\nbark.colour = grey [bark]";

function scenarioEdges(): [string, string][] {
  const scenario = TOPOLOGY.scenarios.find((entry) => entry.id === SCENARIO_ID);
  if (!scenario) throw new Error(`scenario ${SCENARIO_ID} missing from topology`);
  return scenario.edges.filter(([, target]) => target !== "vocab");
}

let traversed: [string, string][] = [];

describe("checks scenarios S-11", () => {
  it("S-11: Ready for the field: packs, model and shell (UC-11).", async () => {
    const host = makeHost();
    const web = host.client("web", workspaceContract);
    // Setup mints: a pack on the device so the readiness checklist and the
    // download plan have something real to report, and the day log whose id
    // scopes the download plan.
    const imported = await web.import_key({
      opId: "op-1",
      title: "Nordic key",
      region: "Nordics",
      licence: "CC0-1.0",
      attribution: "By A. Uthor.",
      content: KEY_TABLE,
    });
    expect(imported.status).toBe("ok");
    if (imported.status !== "ok") throw new Error("import_key setup failed");
    const packId = imported.value.packId;

    const minted = await web.start_day_log({
      opId: "op-2",
      name: "label",
      placeName: "label",
      day: "2026-11-24T09:00:00.000Z",
    });
    expect(minted.status).toBe("ok");
    if (minted.status !== "ok") throw new Error("start_day_log setup failed");

    const readiness = await web.field_readiness({ browser: "label" });
    expect(readiness.status).toBe("ok");
    if (readiness.status !== "ok") throw new Error("field_readiness failed");

    const downloaded = await web.download_pack({
      opId: "op-3",
      packId,
      dayLogId: minted.value.dayLog.id,
    });
    expect(downloaded.status).toBe("ok");
    if (downloaded.status !== "ok") throw new Error("download_pack failed");

    traversed = host.edgesTraversed();
  });

  it("S-11 traverses its 9 edges", () => {
    for (const [from, to] of scenarioEdges()) {
      expect(traversed).toContainEqual([from, to]);
    }
  });
});
