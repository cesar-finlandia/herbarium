import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { contract as placesContract } from "../../places/contract/index.js";
import { addSpecimen } from "../src/op-add-specimen.js";
import { attachPhoto } from "../src/op-attach-photo.js";
import { confirmSpecies } from "../src/op-confirm-species.js";
import { createDayLog } from "../src/op-create-day-log.js";
import { saveTraits } from "../src/op-save-traits.js";
import { SyncDocument, buildDocument, remoteVersions, syncKeyOf } from "../src/sync-document.js";
import { moduleContext } from "./support/context.js";

const CELL = "g100:45000:23000";

function doubles(): Record<string, { operations: Record<string, unknown> }> {
  const keys = createContractDouble(keysContract);
  keys.operations.get_species = async (input: { taxonId: string }) =>
    ok({
      page: {
        head: {
          id: input.taxonId,
          names: { name: "Quercus robur" },
          facts: { rank: "species", family: "Fagaceae", stats: { photoCount: 0, hasStatus: true } },
        },
        body: { traits: [], similar: [] },
        credits: ["Oak key by A. Uthor."],
      },
    });
  const places = createContractDouble(placesContract);
  places.operations.sensitive_policy = async () =>
    ok({ keepCoordinates: true, allowCloud: true, shareCoordinates: true });
  places.operations.strip_exif_rules = async () => ok({ location: "stripped", fields: ["gps"] });
  places.operations.coarse_point = async () => ok({ cell: CELL, coarse: true });
  return { keys, places };
}

type Ctx = ReturnType<typeof moduleContext>;

async function logId(ctx: Ctx, op: string): Promise<string> {
  const log = await createDayLog(ctx, { opId: `${op}-day`, name: "Walk", day: "2026-11-24T09:00:00.000Z" });
  if (log.status !== "ok") throw new Error("expected the day-log to be created");
  return log.value.dayLog.id;
}

async function confirmedId(ctx: Ctx, log: string, op: string, sensitive: boolean): Promise<string> {
  const added = await addSpecimen(ctx, { opId: `${op}-add`, dayLogId: log, sensitive });
  if (added.status !== "ok") throw new Error("expected the specimen to be added");
  const id = added.value.specimen.id;
  const photo = await attachPhoto(ctx, {
    opId: `${op}-photo`,
    specimenId: id,
    photo: { ref: "photo-1", organ: "leaf", size: { width: 800, height: 600 } },
  });
  if (photo.status !== "ok") throw new Error("expected the photo to be attached");
  const saved = await saveTraits(ctx, {
    opId: `${op}-traits`,
    specimenId: id,
    traits: [{ trait: "leaf.length", value: "5", unit: "cm" }],
    provenance: {
      via: { lane: "on_device", model: "fern-v1" },
      cost: { costMicros: 5, callId: "call-1" },
      at: "2026-11-24T09:00:00.000Z",
    },
  });
  if (saved.status !== "ok") throw new Error("expected the traits to be saved");
  const done = await confirmSpecies(ctx, { opId: `${op}-confirm`, specimenId: id, taxonId: "taxon-oak", rank: "species" });
  if (done.status !== "ok") throw new Error("expected the specimen to be confirmed");
  return id;
}

async function specimenRow(ctx: Ctx, id: string): Promise<Record<string, unknown>> {
  const found = await ctx.db.select("specimen", { id });
  if (found.status !== "ok" || found.value[0] === undefined) throw new Error("expected the specimen row");
  return found.value[0];
}

describe("syncDocument", () => {
  it("a document carries day-log, traits, confirmations, cell and credits", async () => {
    const ctx = moduleContext("records", doubles());
    const log = await logId(ctx, "op-1");
    const id = await confirmedId(ctx, log, "op-1", false);
    const built = await buildDocument(ctx, await specimenRow(ctx, id));
    expect(built.status).toBe("ok");
    if (built.status !== "ok") return;
    const document = built.value;
    expect(SyncDocument.safeParse(document).success).toBe(true);
    expect(document.dayLog).toMatchObject({ name: "Walk", placeName: "", day: "2026-11-24T09:00:00.000Z" });
    expect(document.dayLog.syncKey).not.toBe("");
    expect(document.specimen).toMatchObject({
      state: "confirmed", sensitive: false, cloudAllowed: true, lane: "on_device",
      name: "Quercus robur", rank: "species", taxonId: "taxon-oak", family: "Fagaceae",
    });
    expect(document.revision).toBe(Number((await specimenRow(ctx, id))["revision"]));
    expect(document.photos).toEqual([{ ref: "photo-1", organ: "leaf", width: 800, height: 600 }]);
    expect(document.traits).toEqual([{
      trait: "leaf.length", value: "5", unit: "cm", lane: "on_device",
      model: "fern-v1", costMicros: 5, callId: "call-1", at: "2026-11-24T09:00:00.000Z",
    }]);
    expect(document.confirmations).toHaveLength(1);
    expect(document.confirmations[0]).toMatchObject({ taxonId: "taxon-oak", name: "Quercus robur" });
    expect(document.cell).toBe(CELL);
    expect(document.credits).toEqual(["Oak key by A. Uthor."]);
  });

  it("a sensitive specimen names no photograph", async () => {
    const ctx = moduleContext("records", doubles());
    const log = await logId(ctx, "op-1");
    const id = await confirmedId(ctx, log, "op-1", true);
    const built = await buildDocument(ctx, await specimenRow(ctx, id));
    expect(built.status).toBe("ok");
    if (built.status !== "ok") return;
    expect(built.value.specimen.sensitive).toBe(true);
    expect(built.value.photos).toEqual([]);
    expect(SyncDocument.safeParse(built.value).success).toBe(true);
  });

  it("a row without a sync key gets one once", async () => {
    const ctx = moduleContext("records", doubles());
    const log = await logId(ctx, "op-1");
    const made = await ctx.db.insert("specimen", {
      day_log_id: log, created_at: "2026-11-24T09:00:00.000Z", photo_count: 0,
      state: "draft", sensitive: false, revision: 1, op_id: "op-seed",
    });
    if (made.status !== "ok") throw new Error("expected the specimen to be seeded");
    const row = await specimenRow(ctx, made.value.id);
    expect(row["sync_key"]).toBeUndefined();
    const first = await syncKeyOf(ctx, "specimen", row);
    const second = await syncKeyOf(ctx, "specimen", await specimenRow(ctx, made.value.id));
    expect(first).not.toBe("");
    expect(second).toBe(first);
  });

  it("two devices give their first specimens different keys", async () => {
    const first = moduleContext("records", doubles());
    const second = moduleContext("records", doubles());
    const a = await confirmedId(first, await logId(first, "op-a"), "op-a", false);
    const b = await confirmedId(second, await logId(second, "op-b"), "op-b", false);
    const keyA = String((await specimenRow(first, a))["sync_key"]);
    const keyB = String((await specimenRow(second, b))["sync_key"]);
    expect(keyA).not.toBe("");
    expect(keyB).not.toBe("");
    expect(keyA).not.toBe(keyB);
  });

  it("remoteVersions keeps the greatest revision per key and ignores other keys", () => {
    const versions = remoteVersions([
      { key: "sync/aaa/1.json", artifactId: "a1" },
      { key: "sync/aaa/3.json", artifactId: "a3" },
      { key: "sync/aaa/2.json", artifactId: "a2" },
      { key: "sync/bbb/1.json", artifactId: "b1" },
      { key: "exports/pack.json", artifactId: "e1" },
      { key: "sync/aaa/latest.json", artifactId: "bad" },
      { key: "sync/no-revision.json", artifactId: "flat" },
    ]);
    expect(versions).toEqual(new Map([
      ["aaa", { revision: 3, artifactId: "a3" }],
      ["bbb", { revision: 1, artifactId: "b1" }],
    ]));
  });

  it("remoteVersions reads keys with and without the module prefix", () => {
    const versions = remoteVersions([
      { key: "records/sync/aaa/3.json", artifactId: "users/u-1/sync/aaa-3" },
      { key: "records/sync/aaa/1.json", artifactId: "users/u-1/sync/aaa-1" },
      { key: "records/sync/bbb/2.json", artifactId: "users/u-1/sync/bbb-2" },
      { key: "sync/ccc/1.json", artifactId: "users/u-1/sync/ccc-1" },
      { key: "records/exports/pack.json", artifactId: "device-pack" },
    ]);
    expect(versions).toEqual(new Map([
      ["aaa", { revision: 3, artifactId: "users/u-1/sync/aaa-3" }],
      ["bbb", { revision: 2, artifactId: "users/u-1/sync/bbb-2" }],
      ["ccc", { revision: 1, artifactId: "users/u-1/sync/ccc-1" }],
    ]));
  });

  it("a missing key pack leaves the stored credits", async () => {
    const keys = createContractDouble(keysContract);
    keys.operations.get_species = async () =>
      err(makeError({
        class: "not_found",
        code: "keys.not_found",
        userMessage: "No such key.",
        operatorDetail: "keys.not_found: taxon-gone",
        retryable: false,
      }));
    const places = createContractDouble(placesContract);
    places.operations.sensitive_policy = async () =>
      ok({ keepCoordinates: true, allowCloud: true, shareCoordinates: true });
    places.operations.strip_exif_rules = async () => ok({ location: "stripped", fields: ["gps"] });
    places.operations.coarse_point = async () => ok({ cell: CELL, coarse: true });
    const ctx = moduleContext("records", { keys, places });
    const log = await logId(ctx, "op-1");
    const added = await addSpecimen(ctx, { opId: "op-1-add", dayLogId: log, sensitive: false });
    if (added.status !== "ok") throw new Error("expected the specimen to be added");
    const id = added.value.specimen.id;
    const conf = await ctx.db.insert("confirmation", {
      specimen_id: id, taxon_id: "taxon-gone", rank: "species",
      name: "Gone", family: "Goneaceae", at: "2026-11-24T09:00:00.000Z", op_id: "op-1-conf",
    });
    if (conf.status !== "ok") throw new Error("expected the confirmation to be seeded");
    await ctx.db.update("specimen", { id }, { credits: JSON.stringify(["Stored credit."]) });
    const built = await buildDocument(ctx, await specimenRow(ctx, id));
    expect(built.status).toBe("ok");
    if (built.status !== "ok") return;
    expect(built.value.credits).toEqual(["Stored credit."]);
    expect(built.value.confirmations).toHaveLength(1);
  });
});
