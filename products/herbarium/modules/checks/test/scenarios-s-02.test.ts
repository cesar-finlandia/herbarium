import { describe, expect, it } from "vitest";
import { contract as workspaceContract } from "../../workspace/contract/index.js";
import { TOPOLOGY } from "../../../src/compose.js";
import { makeHost } from "./support/host.js";

const SCENARIO_ID = "S-02";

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
  "Family: Betulaceae\nGenus: Betula\nSpecies: Betula pendula Roth | Silver birch\nleaf.length = 5 cm [morph]\nbark.colour = white [bark]\nSpecies: Betula pubescens Ehrh. | Downy birch\nleaf.length = 5 cm [morph]\nbark.colour = grey [bark]";

function scenarioEdges(): [string, string][] {
  const scenario = TOPOLOGY.scenarios.find((entry) => entry.id === SCENARIO_ID);
  if (!scenario) throw new Error(`scenario ${SCENARIO_ID} missing from topology`);
  return scenario.edges.filter(([, target]) => target !== "vocab");
}

let traversed: [string, string][] = [];

describe("checks scenarios S-02", () => {
  it("S-02: A tie is repaired, queued offline, then escalated with a plate (UC-04).", async () => {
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
      "actor@on_device": {
        ...AI_RESULT,
        text: '{"traits": [{"trait": "bark.colour", "value": "unseen"}]}',
      },
      "actor@in_cloud": {
        ...AI_RESULT,
        text: '{"traits": [{"trait": "bark.colour", "value": "unseen"}]}',
      },
    });
    const web = host.client("web", workspaceContract);
    // Setup mints: the pack the tie is admitted against, and the day log that
    // holds the specimen. The capture stays non-sensitive so the tie queues
    // offline instead of taking the sensitive path.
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
      day: "2026-11-24T09:00:00.000Z",
    });
    expect(minted.status).toBe("ok");
    if (minted.status !== "ok") throw new Error("start_day_log setup failed");
    const dayLogId = minted.value.dayLog.id;

    const captured = await web.capture_specimen({
      opId: "op-1",
      dayLogId,
      photos: [{ ref: "label", organ: "leaf", size: { width: 1, height: 1 } }],
      sensitive: false,
    });
    expect(captured.status).toBe("ok");
    if (captured.status !== "ok") throw new Error("capture_specimen setup failed");
    const specimenId = captured.value.specimen.id;

    const identified = await web.identify_specimen({ opId: "op-2", specimenId });
    expect(identified.status).toBe("ok");
    if (identified.status !== "ok") throw new Error("identify_specimen failed");

    const resolved = await web.resolve_tie({ opId: "op-3", specimenId });
    expect(resolved.status).toBe("ok");
    if (resolved.status !== "ok") throw new Error("resolve_tie failed");

    traversed = host.edgesTraversed();
  });

  it("S-02 traverses its 13 edges", () => {
    for (const [from, to] of scenarioEdges()) {
      expect(traversed).toContainEqual([from, to]);
    }
  });
});
