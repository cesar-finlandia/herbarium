import { describe, expect, it } from "vitest";
import { contract as workspaceContract } from "../../workspace/contract/index.js";
import { TOPOLOGY } from "../../../src/compose.js";
import { makeHost } from "./support/host.js";

const SCENARIO_ID = "S-01";

function scenarioEdges(): [string, string][] {
  const scenario = TOPOLOGY.scenarios.find((entry) => entry.id === SCENARIO_ID);
  if (!scenario) throw new Error(`scenario ${SCENARIO_ID} missing from topology`);
  return scenario.edges.filter(([, target]) => target !== "vocab");
}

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

let traversed: [string, string][] = [];

describe("checks scenarios S-01", () => {
  it("S-01: A first specimen offline: capture, extract, verify, confirm (UC-03, UC-05).", async () => {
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
    // Import the pack the truth engine admits against: confirm_record needs a real
    // taxon admitted by the specimen traits, so the pack id substituted downstream
    // comes from import_key, as the plan's substitution legend names it.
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
    // Mint the day log first: capture_specimen stores under a day_log row, so the
    // day-log id substituted into its input comes from start_day_log. The ordered
    // fourth call below replays the same operation id and returns the same day log.
    const minted = await web.start_day_log({
      opId: "op-4",
      name: "label",
      placeName: "label",
      day: "2026-11-24T09:00:00.000Z",
    });
    expect(minted.status).toBe("ok");
    if (minted.status !== "ok") throw new Error("start_day_log setup failed");
    const dayLogId = minted.value.dayLog.id;

    const captured = await web.capture_specimen({
      opId: "op-1",
      dayLogId,
      photos: [{ ref: "label", organ: "leaf", size: { width: 1, height: 1 } }],
      sensitive: true,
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

    const started = await web.start_day_log({
      opId: "op-4",
      name: "label",
      placeName: "label",
      day: "2026-11-24T09:00:00.000Z",
    });
    expect(started.status).toBe("ok");
    if (started.status !== "ok") throw new Error("start_day_log failed");

    traversed = host.edgesTraversed();
  });

  it("S-01 traverses its 16 edges", () => {
    for (const [from, to] of scenarioEdges()) {
      expect(traversed).toContainEqual([from, to]);
    }
  });
});
