import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { contract as placesContract } from "../../places/contract/index.js";
import { addSpecimen } from "../src/op-add-specimen.js";
import { attachPhoto } from "../src/op-attach-photo.js";
import { confirmSpecies } from "../src/op-confirm-species.js";
import { createDayLog } from "../src/op-create-day-log.js";
import { exportRecordPack } from "../src/op-export-record-pack.js";
import { applyDocument } from "../src/sync-apply.js";
import type { SyncDocumentValue } from "../src/sync-document.js";
import { saveTraits } from "../src/op-save-traits.js";
import { moduleContext } from "./support/context.js";

const CREDITS: Record<string, string[]> = {
  "taxon-oak": ["Oak key by A. Uthor.", "Shared credit."],
  "taxon-pine": ["Pine key by B. Otany.", "Shared credit."],
};
const NAMES: Record<string, string> = { "taxon-oak": "Quercus robur", "taxon-pine": "Pinus sylvestris" };
const NEAR = "g100:45000:23000";
const WIDE = "g800:56000:28000";

function doubles(fallback = NEAR): Record<string, { operations: Record<string, unknown> }> {
  const keys = createContractDouble(keysContract);
  keys.operations.get_species = async (input: { taxonId: string }) =>
    ok({
      page: {
        head: {
          id: input.taxonId,
          names: { name: NAMES[input.taxonId] ?? "Unknown" },
          facts: { rank: "species", family: "Fagaceae", stats: { photoCount: 0, hasStatus: true } },
        },
        body: { traits: [], similar: [] },
        credits: CREDITS[input.taxonId] ?? [],
      },
    });
  const places = createContractDouble(placesContract);
  places.operations.sensitive_policy = async () =>
    ok({ keepCoordinates: true, allowCloud: true, shareCoordinates: true });
  places.operations.strip_exif_rules = async () => ok({ location: "stripped", fields: ["gps"] });
  places.operations.coarse_point = async () => ok({ cell: fallback, coarse: true });
  return { keys, places };
}

type Ctx = ReturnType<typeof moduleContext>;

async function logId(ctx: Ctx, op: string): Promise<string> {
  const log = await createDayLog(ctx, { opId: `${op}-day`, name: "Walk", day: "2026-11-24T09:00:00.000Z" });
  if (log.status !== "ok") throw new Error("expected the day-log to be created");
  return log.value.dayLog.id;
}

async function specId(ctx: Ctx, log: string, op: string, sensitive: boolean): Promise<string> {
  const added = await addSpecimen(ctx, { opId: `${op}-add`, dayLogId: log, sensitive });
  if (added.status !== "ok") throw new Error("expected the specimen to be added");
  return added.value.specimen.id;
}

async function confirmed(ctx: Ctx, spec: string, op: string, taxon: string): Promise<void> {
  const photo = await attachPhoto(ctx, {
    opId: `${op}-photo`,
    specimenId: spec,
    photo: { ref: "photo-1", organ: "leaf", size: { width: 800, height: 600 } },
  });
  if (photo.status !== "ok") throw new Error("expected the photo to be attached");
  const saved = await saveTraits(ctx, {
    opId: `${op}-traits`,
    specimenId: spec,
    traits: [{ trait: "leaf.length", value: "5", unit: "cm" }],
    provenance: {
      via: { lane: "on_device", model: "fern-v1" },
      cost: { costMicros: 5 },
      at: "2026-11-24T09:00:00.000Z",
    },
  });
  if (saved.status !== "ok") throw new Error("expected the traits to be saved");
  const done = await confirmSpecies(
    ctx,
    { opId: `${op}-confirm`, specimenId: spec, taxonId: taxon, rank: "species" },
  );
  if (done.status !== "ok") throw new Error("expected the specimen to be confirmed");
}

function receivedDoc(patch: Partial<SyncDocumentValue> = {}): SyncDocumentValue {
  return {
    format: "herbarium-sync",
    version: 1,
    syncKey: "key-1",
    revision: 4,
    dayLog: { syncKey: "log-1", name: "Walk", placeName: "Fells", day: "2026-11-24T09:00:00.000Z" },
    specimen: {
      createdAt: "2026-11-24T09:00:00.000Z", state: "confirmed", sensitive: false,
      cloudAllowed: true, lane: "in_cloud", name: "Quercus robur", rank: "species",
      taxonId: "taxon-oak", family: "Fagaceae", tieResolved: false,
      tieLane: "", rejectNote: "", photoCount: 0,
    },
    photos: [],
    traits: [],
    confirmations: [],
    cell: NEAR,
    credits: ["Stored credit."],
    ...patch,
  };
}

async function packOf(ctx: Ctx, fileRef: string): Promise<Record<string, unknown>> {
  const body = await ctx.files.get(fileRef as never);
  if (body.status !== "ok") throw new Error("expected the file to be readable");
  return JSON.parse(new TextDecoder().decode(body.value)) as Record<string, unknown>;
}

describe("exportRecordPack", () => {
  it("a pack lists specimens with lanes, costs and confirmations", async () => {
    const ctx = moduleContext("records", doubles());
    const log = await logId(ctx, "op-1");
    const spec = await specId(ctx, log, "op-1", false);
    await confirmed(ctx, spec, "op-1", "taxon-oak");
    const result = await exportRecordPack(ctx, { opId: "op-pack", dayLogId: log });
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    const document = await packOf(ctx, result.value.fileRef);
    expect(document["format"]).toBe("record-pack");
    expect(document["version"]).toBe(1);
    expect(document["dayLog"]).toMatchObject({ name: "Walk", day: "2026-11-24T09:00:00.000Z" });
    const specimens = document["specimens"] as Record<string, unknown>[];
    expect(specimens).toHaveLength(1);
    expect(specimens[0]).toMatchObject({
      id: spec,
      state: "confirmed",
      sensitive: false,
      name: "Quercus robur",
      rank: "species",
      cell: NEAR,
      photos: [{ ref: "photo-1", organ: "leaf", width: 800, height: 600 }],
      traits: [{
        trait: "leaf.length",
        value: "5",
        unit: "cm",
        lane: "on_device",
        model: "fern-v1",
        costMicros: 5,
      }],
      confirmation: { name: "Quercus robur", rank: "species" },
    });
  });

  it("attributions come from the key credits of confirmed taxa", async () => {
    const ctx = moduleContext("records", doubles());
    const log = await logId(ctx, "op-1");
    await confirmed(ctx, await specId(ctx, log, "op-1", false), "op-1", "taxon-oak");
    await confirmed(ctx, await specId(ctx, log, "op-2", false), "op-2", "taxon-pine");
    const result = await exportRecordPack(ctx, { opId: "op-pack", dayLogId: log });
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    const document = await packOf(ctx, result.value.fileRef);
    expect(document["attributions"]).toEqual([
      "Oak key by A. Uthor.",
      "Pine key by B. Otany.",
      "Shared credit.",
    ]);
  });

  it("a sensitive specimen carries only its wide cell", async () => {
    const ctx = moduleContext("records", doubles(WIDE));
    const log = await logId(ctx, "op-1");
    const spec = await specId(ctx, log, "op-1", true);
    await confirmed(ctx, spec, "op-1", "taxon-oak");
    const result = await exportRecordPack(ctx, { opId: "op-pack", dayLogId: log });
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    const document = await packOf(ctx, result.value.fileRef);
    const specimens = document["specimens"] as Record<string, unknown>[];
    expect(specimens[0]).toMatchObject({ sensitive: true, cell: WIDE });
  });

  it("a received record keeps its stored cell", async () => {
    const paired = doubles();
    const places = createContractDouble(placesContract);
    places.operations.coarse_point = async () =>
      err(makeError({
        class: "not_found",
        code: "places.not_found",
        userMessage: "No cell on this device.",
        operatorDetail: "places.not_found",
        retryable: false,
      }));
    const ctx = moduleContext("records", { keys: paired.keys, places });
    await applyDocument(ctx, receivedDoc());
    const logs = await ctx.db.select("day_log", {});
    if (logs.status !== "ok" || logs.value[0] === undefined) throw new Error("expected the log");
    const result = await exportRecordPack(ctx, { opId: "op-pack", dayLogId: String(logs.value[0]["id"]) });
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    const document = await packOf(ctx, result.value.fileRef);
    const specimens = document["specimens"] as Record<string, unknown>[];
    expect(specimens[0]).toMatchObject({ cell: NEAR });
    expect(document["attributions"]).toEqual(["Stored credit."]);
  });

  it("a missing key pack keeps the stored credits", async () => {
    const keys = createContractDouble(keysContract);
    keys.operations.get_species = async () =>
      err(makeError({
        class: "not_found",
        code: "keys.not_found",
        userMessage: "No such key.",
        operatorDetail: "keys.not_found",
        retryable: false,
      }));
    const ctx = moduleContext("records", { keys, places: doubles().places });
    await applyDocument(ctx, receivedDoc({
      confirmations: [{
        taxonId: "taxon-gone", rank: "species",
        name: "Gone", family: "Goneaceae", at: "2026-11-24T09:00:00.000Z",
      }],
    }));
    const logs = await ctx.db.select("day_log", {});
    if (logs.status !== "ok" || logs.value[0] === undefined) throw new Error("expected the log");
    const result = await exportRecordPack(ctx, { opId: "op-pack", dayLogId: String(logs.value[0]["id"]) });
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    const document = await packOf(ctx, result.value.fileRef);
    expect(document["attributions"]).toEqual(["Stored credit."]);
  });

  it("an unknown day-log is not_found", async () => {
    const ctx = moduleContext("records", doubles());
    const result = await exportRecordPack(ctx, { opId: "op-pack", dayLogId: "id-1" });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("records.not_found");
  });

  it("the same operation id writes the same file key", async () => {
    const ctx = moduleContext("records", doubles());
    const log = await logId(ctx, "op-1");
    const first = await exportRecordPack(ctx, { opId: "op-pack", dayLogId: log });
    const second = await exportRecordPack(ctx, { opId: "op-pack", dayLogId: log });
    expect(first.status).toBe("ok");
    expect(second.status).toBe("ok");
    const listed = await ctx.files.list("exports/");
    if (listed.status !== "ok") throw new Error("expected the exports to be listed");
    expect(listed.value.map((ref) => ref.key)).toEqual([
      `exports/${log}-op-pack.json`,
      `exports/${log}-op-pack.json`,
    ]);
  });
});
