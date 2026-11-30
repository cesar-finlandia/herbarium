import { describe, expect, it } from "vitest";
import { contract as workspaceContract } from "../../workspace/contract/index.js";
import { TOPOLOGY } from "../../../src/compose.js";
import { makeHost } from "./support/host.js";

const SCENARIO_ID = "S-04";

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

describe("checks scenarios S-04", () => {
  it("S-04: A card is shared from the day log (UC-10).", async () => {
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
    // Setup mints: the pack the flora comes from, the day log holding the
    // specimen, and the identification that yields real taxon ids for the
    // read/compare calls below.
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
    const packId = imported.value.packId;

    const minted = await web.start_day_log({
      opId: "op-0",
      name: "label",
      placeName: "label",
      day: "2026-11-24T09:00:00.000Z",
    });
    expect(minted.status).toBe("ok");
    if (minted.status !== "ok") throw new Error("start_day_log setup failed");

    const captured = await web.capture_specimen({
      opId: "op-0",
      dayLogId: minted.value.dayLog.id,
      photos: [{ ref: "label", organ: "leaf", size: { width: 1, height: 1 } }],
      sensitive: false,
    });
    expect(captured.status).toBe("ok");
    if (captured.status !== "ok") throw new Error("capture_specimen setup failed");

    const identified = await web.identify_specimen({ opId: "op-0", specimenId: captured.value.specimen.id });
    expect(identified.status).toBe("ok");
    if (identified.status !== "ok") throw new Error("identify_specimen setup failed");
    const candidates = identified.value.candidates ?? [];
    if (candidates.length < 2) throw new Error("identify_specimen setup produced no pair to compare");
    const aTaxonId = candidates[0]?.names.taxonId;
    const bTaxonId = candidates[1]?.names.taxonId;
    if (aTaxonId === undefined || bTaxonId === undefined) throw new Error("tie candidates lack taxon ids");

    const browsed = await web.browse_flora({ query: "label", packId, parentId: "id-1" });
    expect(browsed.status).toBe("ok");
    if (browsed.status !== "ok") throw new Error("browse_flora failed");

    const shared = await web.share_card({ specimenId: captured.value.specimen.id, kind: "record" });
    expect(shared.status).toBe("ok");
    if (shared.status !== "ok") throw new Error("share_card failed");

    const species = await web.read_species({ taxonId: aTaxonId });
    expect(species.status).toBe("ok");
    if (species.status !== "ok") throw new Error("read_species failed");

    const compared = await web.compare_taxa({
      traits: [{ trait: "leaf.length", value: "5" }],
      aTaxonId,
      bTaxonId,
    });
    expect(compared.status).toBe("ok");
    if (compared.status !== "ok") throw new Error("compare_taxa failed");

    traversed = host.edgesTraversed();
  });

  it("S-04 traverses its 11 edges", () => {
    for (const [from, to] of scenarioEdges()) {
      expect(traversed).toContainEqual([from, to]);
    }
  });
});
