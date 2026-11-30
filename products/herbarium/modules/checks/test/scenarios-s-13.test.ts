import { describe, expect, it } from "vitest";
import { contract as workspaceContract } from "../../workspace/contract/index.js";
import { contract as keysContract } from "../../keys/contract/index.js";
import { contract as rulesContract } from "../../rules/contract/index.js";
import { contract as recordsContract } from "../../records/contract/index.js";
import { contract as circleContract } from "../../circle/contract/index.js";
import { contract as runsContract } from "../../runs/contract/index.js";
import { contract as placesContract } from "../../places/contract/index.js";
import { contract as settingsContract } from "../../settings/contract/index.js";
import { contract as webContract } from "../../web/contract/index.js";
import { contract as androidContract } from "../../android/contract/index.js";
import { TOPOLOGY } from "../../../src/compose.js";
import { makeHost } from "./support/host.js";

const SCENARIO_ID = "S-13";

const AI_RESULT = {
  text: "",
  tokensIn: 1,
  tokensOut: 1,
  costMicros: 1,
  model: "fixture-model",
  provider: "fixture",
  cacheStatus: "miss",
} as const;

const KEY_TABLE =
  "Family: Betulaceae\nGenus: Betula\nSpecies: Betula pendula Roth | Silver birch\nleaf.length = 5 cm [morph]\nbark.colour = white [bark]";

const CHECK_TARGETS = {
  keys: keysContract,
  rules: rulesContract,
  records: recordsContract,
  circle: circleContract,
  runs: runsContract,
  places: placesContract,
  settings: settingsContract,
  workspace: workspaceContract,
  web: webContract,
  android: androidContract,
} as const;

function scenarioEdges(): [string, string][] {
  const scenario = TOPOLOGY.scenarios.find((entry) => entry.id === SCENARIO_ID);
  if (!scenario) throw new Error(`scenario ${SCENARIO_ID} missing from topology`);
  return scenario.edges.filter(([, target]) => target !== "vocab");
}

let traversed: [string, string][] = [];

describe("checks scenarios S-13", () => {
  it("S-13: A new user's first verified record in three minutes (UC-01, UC-12, UC-13).", async () => {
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
    // Setup mints: the single-species pack the flora browser reads (one
    // taxon, so the later identify is decisive and the record confirms),
    // and the day log the capture belongs to.
    const imported = await web.import_key({
      opId: "op-0",
      title: "Nordic key",
      region: "Nordics",
      licence: "CC0-1.0",
      attribution: "By A. Uthor.",
      content: KEY_TABLE,
    });
    expect(imported.status).toBe("ok");
    if (imported.status !== "ok") throw new Error("import_key setup failed");

    const minted = await web.start_day_log({
      opId: "op-9",
      name: "label",
      placeName: "label",
      day: "2026-11-24T09:00:00.000Z",
    });
    expect(minted.status).toBe("ok");
    if (minted.status !== "ok") throw new Error("start_day_log setup failed");
    const dayLogId = minted.value.dayLog.id;

    const browsed = await web.browse_flora({
      query: "label",
      packId: imported.value.packId,
      parentId: "id-1",
    });
    expect(browsed.status).toBe("ok");
    if (browsed.status !== "ok") throw new Error("browse_flora failed");

    // The Android shell is the caller of the offline capture.
    const captured = await host.client("android", workspaceContract).capture_specimen({
      opId: "op-1",
      dayLogId,
      photos: [{ ref: "label", organ: "leaf", size: { width: 1, height: 1 } }],
      sensitive: false,
      latE5: 1,
      lonE5: 1,
    });
    expect(captured.status).toBe("ok");
    if (captured.status !== "ok") throw new Error("capture_specimen failed");
    const specimenId = captured.value.specimen.id;

    const identified = await web.identify_specimen({ opId: "op-2", specimenId });
    expect(identified.status).toBe("ok");
    if (identified.status !== "ok") throw new Error("identify_specimen failed");

    const confirmed = await web.confirm_record({
      opId: "op-3",
      specimenId,
      taxonId: identified.value.candidates[0]?.names.taxonId ?? "id-1",
      rank: identified.value.rank ?? "species",
    });
    expect(confirmed.status).toBe("ok");
    if (confirmed.status !== "ok") throw new Error("confirm_record failed");

    const outing = await web.manage_outing({ opId: "op-4", dayLogId, targets: ["label"] });
    expect(outing.status).toBe("ok");
    if (outing.status !== "ok") throw new Error("manage_outing failed");

    // The checks module owns no operations; the scenario's checks edges are
    // traversed by asking each other module to describe itself as the checks
    // caller through the composition root.
    for (const [name, contract] of Object.entries(CHECK_TARGETS)) {
      const described = await host.client("checks", contract).describe({});
      expect(described.status, `checks describe ${name}`).toBe("ok");
    }

    traversed = host.edgesTraversed();
  });

  it("S-13 traverses its 32 edges", () => {
    for (const [from, to] of scenarioEdges()) {
      expect(traversed).toContainEqual([from, to]);
    }
  });
});
