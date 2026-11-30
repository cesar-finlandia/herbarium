import { describe, expect, it } from "vitest";
import { contract as workspaceContract } from "../../workspace/contract/index.js";
import { TOPOLOGY } from "../../../src/compose.js";
import { makeHost } from "./support/host.js";

const SCENARIO_ID = "S-14";

const AI_RESULT = {
  text: "",
  tokensIn: 1,
  tokensOut: 1,
  costMicros: 1,
  model: "fixture-model",
  provider: "fixture",
  cacheStatus: "miss",
} as const;

const TIE_TABLE =
  "Family: Betulaceae\nGenus: Betula\nSpecies: Betula pendula Roth | Silver birch\nleaf.length = 5 cm [morph]\nbark.colour = white [bark]\nSpecies: Betula pubescens Ehrh. | Downy birch\nleaf.length = 5 cm [morph]\nbark.colour = grey [bark]";
const SINGLE_TABLE =
  "Family: Betulaceae\nGenus: Betula\nSpecies: Betula pendula Roth | Silver birch\nleaf.length = 5 cm [morph]\nbark.colour = white [bark]";

function scenarioEdges(): [string, string][] {
  const scenario = TOPOLOGY.scenarios.find((entry) => entry.id === SCENARIO_ID);
  if (!scenario) throw new Error(`scenario ${SCENARIO_ID} missing from topology`);
  return scenario.edges.filter(([, target]) => target !== "vocab");
}

let traversed: [string, string][] = [];

describe("checks scenarios S-14", () => {
  it("S-14: Failure paths: cloud unreachable, cap reached, no key, bad licence, offline pack, sensitive card, removed member.", async () => {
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
    // Setup mints, in order: the single-species pack is imported and the
    // second specimen identified BEFORE the tie pack exists, so its identify
    // stays decisive while the first specimen still ties.
    const single = await web.import_key({
      opId: "op-20",
      title: "Single key",
      region: "Nordics",
      licence: "CC0-1.0",
      attribution: "By A. Uthor.",
      content: SINGLE_TABLE,
    });
    expect(single.status).toBe("ok");
    if (single.status !== "ok") throw new Error("single-species import_key setup failed");

    const minted = await web.start_day_log({
      opId: "op-21",
      name: "label",
      placeName: "label",
      day: "2026-11-24T09:00:00.000Z",
    });
    expect(minted.status).toBe("ok");
    if (minted.status !== "ok") throw new Error("start_day_log setup failed");
    const dayLogId = minted.value.dayLog.id;

    const capB = await web.capture_specimen({
      opId: "op-22",
      dayLogId,
      photos: [{ ref: "label", organ: "leaf", size: { width: 1, height: 1 } }],
      sensitive: false,
    });
    expect(capB.status).toBe("ok");
    if (capB.status !== "ok") throw new Error("capture_specimen B setup failed");
    const ideB = await web.identify_specimen({ opId: "op-23", specimenId: capB.value.specimen.id });
    expect(ideB.status).toBe("ok");
    if (ideB.status !== "ok") throw new Error("identify_specimen B setup failed");

    const tie = await web.import_key({
      opId: "op-24",
      title: "Tie key",
      region: "Nordics",
      licence: "CC0-1.0",
      attribution: "By A. Uthor.",
      content: TIE_TABLE,
    });
    expect(tie.status).toBe("ok");
    if (tie.status !== "ok") throw new Error("tie import_key setup failed");
    const capA = await web.capture_specimen({
      opId: "op-25",
      dayLogId,
      photos: [{ ref: "label", organ: "leaf", size: { width: 1, height: 1 } }],
      sensitive: false,
    });
    expect(capA.status).toBe("ok");
    if (capA.status !== "ok") throw new Error("capture_specimen A setup failed");
    const ideA = await web.identify_specimen({ opId: "op-26", specimenId: capA.value.specimen.id });
    expect(ideA.status).toBe("ok");
    if (ideA.status !== "ok") throw new Error("identify_specimen A setup failed");
    const sidA = capA.value.specimen.id;
    const sidB = capB.value.specimen.id;

    const resolved = await web.resolve_tie({ opId: "op-1", specimenId: sidA });
    expect(resolved.status).toBe("ok");
    if (resolved.status !== "ok") throw new Error("resolve_tie failed");

    const synced = await web.sync_records({ opId: "op-2", limit: 25 });
    expect(synced.status).toBe("ok");
    if (synced.status !== "ok") throw new Error("sync_records failed");

    const imported = await web.import_key({
      opId: "op-3",
      title: "Third key",
      region: "Nordics",
      licence: "CC0-1.0",
      attribution: "By A. Uthor.",
      content: SINGLE_TABLE,
    });
    expect(imported.status).toBe("ok");
    if (imported.status !== "ok") throw new Error("import_key failed");

    const downloaded = await web.download_pack({
      opId: "op-4",
      packId: imported.value.packId,
      dayLogId,
    });
    expect(downloaded.status).toBe("ok");
    if (downloaded.status !== "ok") throw new Error("download_pack failed");

    const readiness = await web.field_readiness({ browser: "label" });
    expect(readiness.status).toBe("ok");
    if (readiness.status !== "ok") throw new Error("field_readiness failed");

    const exported = await web.export_records({
      opId: "op-6",
      dayLogId,
      format: "pack",
      keepCoordinates: true,
    });
    expect(exported.status).toBe("ok");
    if (exported.status !== "ok") throw new Error("export_records failed");

    const shared = await web.share_card({ specimenId: sidA, kind: "record" });
    expect(shared.status).toBe("ok");
    if (shared.status !== "ok") throw new Error("share_card failed");

    if (ideB.status !== "ok") throw new Error("identify_specimen B setup failed");
    const confirmed = await web.confirm_record({
      opId: "op-8",
      specimenId: sidB,
      taxonId: ideB.value.candidates[0]?.names.taxonId ?? "id-1",
      rank: ideB.value.rank ?? "species",
    });
    expect(confirmed.status).toBe("ok");
    if (confirmed.status !== "ok") throw new Error("confirm_record failed");

    const browsed = await web.browse_flora({
      query: "label",
      packId: imported.value.packId,
      parentId: "id-1",
    });
    expect(browsed.status).toBe("ok");
    if (browsed.status !== "ok") throw new Error("browse_flora failed");

    const outing = await web.manage_outing({ opId: "op-10", dayLogId, targets: ["label"] });
    expect(outing.status).toBe("ok");
    if (outing.status !== "ok") throw new Error("manage_outing failed");

    const managed = await web.manage_records({ dayLogId, state: "draft" });
    expect(managed.status).toBe("ok");
    if (managed.status !== "ok") throw new Error("manage_records failed");

    const mapped = await web.map_records({ dayLogId, zoom: 1 });
    expect(mapped.status).toBe("ok");
    if (mapped.status !== "ok") throw new Error("map_records failed");

    // The last call is schema-valid but the product refuses it: the caller
    // is not a circle member, which the circle contract declares as
    // `rejected`. The refusal happens inside the circle provider, after the
    // composition root has entered it.
    const collaborated = await web.collaborate_circle({
      opId: "op-13",
      specimenId: sidA,
      action: "validate",
    });
    expect(collaborated.status).toBe("error");
    if (collaborated.status !== "error") throw new Error("collaborate_circle was expected to be refused");
    expect(collaborated.error.code).toBe("workspace.rejected");

    traversed = host.edgesTraversed();
  });

  it("S-14 traverses its 18 edges", () => {
    for (const [from, to] of scenarioEdges()) {
      expect(traversed).toContainEqual([from, to]);
    }
  });
});
