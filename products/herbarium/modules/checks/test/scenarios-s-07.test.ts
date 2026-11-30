import { describe, expect, it } from "vitest";
import { contract as workspaceContract } from "../../workspace/contract/index.js";
import { TOPOLOGY } from "../../../src/compose.js";
import { makeHost } from "./support/host.js";

const SCENARIO_ID = "S-07";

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

function scenarioEdges(): [string, string][] {
  const scenario = TOPOLOGY.scenarios.find((entry) => entry.id === SCENARIO_ID);
  if (!scenario) throw new Error(`scenario ${SCENARIO_ID} missing from topology`);
  return scenario.edges.filter(([, target]) => target !== "vocab");
}

let traversed: [string, string][] = [];

describe("checks scenarios S-07", () => {
  it("S-07: Export a day and open it on another device (UC-07).", async () => {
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
    // Setup builds the day the scenario exports: the pack, the day log, and
    // one confirmed record. The export's attribution lookup reaches `keys`
    // only over the day's confirmations, so the `[records,keys]` edge the
    // scenario requires needs the confirm below.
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
      opId: "op-0",
      name: "label",
      placeName: "label",
      day: "2026-11-24T09:00:00.000Z",
    });
    expect(minted.status).toBe("ok");
    if (minted.status !== "ok") throw new Error("start_day_log setup failed");
    const dayLogId = minted.value.dayLog.id;

    const captured = await web.capture_specimen({
      opId: "op-0",
      dayLogId,
      photos: [{ ref: "label", organ: "leaf", size: { width: 1, height: 1 } }],
      sensitive: true,
      latE5: 1,
      lonE5: 1,
    });
    expect(captured.status).toBe("ok");
    if (captured.status !== "ok") throw new Error("capture_specimen setup failed");

    const identified = await web.identify_specimen({ opId: "op-0", specimenId: captured.value.specimen.id });
    expect(identified.status).toBe("ok");
    if (identified.status !== "ok") throw new Error("identify_specimen setup failed");

    const confirmed = await web.confirm_record({
      opId: "op-0",
      specimenId: captured.value.specimen.id,
      taxonId: identified.value.candidates[0]?.names.taxonId ?? "id-1",
      rank: identified.value.rank ?? "species",
    });
    expect(confirmed.status).toBe("ok");
    if (confirmed.status !== "ok") throw new Error("confirm_record setup failed");

    const exported = await web.export_records({
      opId: "op-1",
      dayLogId,
      format: "pack",
      keepCoordinates: true,
    });
    expect(exported.status).toBe("ok");
    if (exported.status !== "ok") throw new Error("export_records failed");

    const synced = await web.sync_records({ opId: "op-2", limit: 25 });
    expect(synced.status).toBe("ok");
    if (synced.status !== "ok") throw new Error("sync_records failed");

    traversed = host.edgesTraversed();
  });

  it("S-07 traverses its 11 edges", () => {
    for (const [from, to] of scenarioEdges()) {
      expect(traversed).toContainEqual([from, to]);
    }
  });
});
