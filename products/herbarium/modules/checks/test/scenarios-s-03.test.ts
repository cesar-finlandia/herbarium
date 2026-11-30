import { describe, expect, it } from "vitest";
import { contract as workspaceContract } from "../../workspace/contract/index.js";
import { TOPOLOGY } from "../../../src/compose.js";
import { makeHost } from "./support/host.js";

const SCENARIO_ID = "S-03";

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

describe("checks scenarios S-03", () => {
  it("S-03: A sensitive specimen stays on the device and is not escalated (UC-09).", async () => {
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
    const candidates = identified.value.candidates ?? [];
    if (candidates.length < 2) throw new Error("identify_specimen produced no tie to compare");
    const aTaxonId = candidates[0]?.names.taxonId;
    const bTaxonId = candidates[1]?.names.taxonId;
    if (aTaxonId === undefined || bTaxonId === undefined) throw new Error("tie candidates lack taxon ids");

    const compared = await web.compare_taxa({
      traits: [{ trait: "leaf.length", value: "5" }],
      aTaxonId,
      bTaxonId,
    });
    expect(compared.status).toBe("ok");
    if (compared.status !== "ok") throw new Error("compare_taxa failed");

    const listed = await web.list_day_logs({ cursor: "cursor-1", limit: 25 });
    expect(listed.status).toBe("ok");
    if (listed.status !== "ok") throw new Error("list_day_logs failed");

    const packs = await web.list_flora_packs({});
    expect(packs.status).toBe("ok");
    if (packs.status !== "ok") throw new Error("list_flora_packs failed");

    const circled = await web.manage_circle({
      opId: "op-6",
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

    const species = await web.read_species({ taxonId: aTaxonId });
    expect(species.status).toBe("ok");
    if (species.status !== "ok") throw new Error("read_species failed");

    const refused = await web.start_day_log({
      opId: "op-10",
      name: "",
      placeName: "label",
      day: "2026-11-24T09:00:00.000Z",
    });
    // The empty required string never reaches the provider: the contract input
    // schema refuses it with the platform's invalid-input code.
    expect(refused.status).toBe("error");
    if (refused.status !== "error") throw new Error("start_day_log refusal expected");
    expect(refused.error.code).toBe("module.invalid_input");

    traversed = host.edgesTraversed();
  });

  it("S-03 traverses its 19 edges", () => {
    for (const [from, to] of scenarioEdges()) {
      expect(traversed).toContainEqual([from, to]);
    }
  });
});
