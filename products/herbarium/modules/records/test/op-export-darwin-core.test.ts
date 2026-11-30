import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { contract as placesContract } from "../../places/contract/index.js";
import { addSpecimen } from "../src/op-add-specimen.js";
import { attachPhoto } from "../src/op-attach-photo.js";
import { confirmSpecies } from "../src/op-confirm-species.js";
import { createDayLog } from "../src/op-create-day-log.js";
import { exportDarwinCore } from "../src/op-export-darwin-core.js";
import { saveTraits } from "../src/op-save-traits.js";
import { applyDocument } from "../src/sync-apply.js";
import type { SyncDocumentValue } from "../src/sync-document.js";
import { moduleContext } from "./support/context.js";

const HEADER = "occurrenceID,basisOfRecord,eventDate,scientificName,taxonRank,family,"
  + "decimalLatitude,decimalLongitude,coordinateUncertaintyInMeters,"
  + "identifiedBy,identificationVerificationStatus,associatedMedia";
const NAMES: Record<string, string> = { "taxon-oak": "Quercus robur", "taxon-comma": "Quercus, robur" };

function doubles(): Record<string, { operations: Record<string, unknown> }> {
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
        credits: [],
      },
    });
  const places = createContractDouble(placesContract);
  places.operations.sensitive_policy = async () =>
    ok({ keepCoordinates: true, allowCloud: true, shareCoordinates: true });
  places.operations.strip_exif_rules = async () => ok({ location: "stripped", fields: ["gps"] });
  places.operations.coarse_point = async () => ok({ cell: "g100:45000:23000", coarse: true });
  return { keys, places };
}

type Ctx = ReturnType<typeof moduleContext>;

async function logId(ctx: Ctx, op: string): Promise<string> {
  const log = await createDayLog(ctx, { opId: `${op}-day`, name: "Walk", day: "2026-11-24T09:00:00.000Z" });
  if (log.status !== "ok") throw new Error("expected the day-log to be created");
  return log.value.dayLog.id;
}

async function confirmed(
  ctx: Ctx,
  log: string,
  op: string,
  taxon: string,
  sensitive: boolean,
  photo: boolean,
): Promise<string> {
  const added = await addSpecimen(ctx, { opId: `${op}-add`, dayLogId: log, sensitive });
  if (added.status !== "ok") throw new Error("expected the specimen to be added");
  const id = added.value.specimen.id;
  if (photo) {
    const attached = await attachPhoto(ctx, {
      opId: `${op}-photo`,
      specimenId: id,
      photo: { ref: "photo-1", organ: "leaf", size: { width: 10, height: 10 } },
    });
    if (attached.status !== "ok") throw new Error("expected the photo to be attached");
  }
  const saved = await saveTraits(ctx, {
    opId: `${op}-traits`,
    specimenId: id,
    traits: [{ trait: "leaf.length", value: "5", unit: "cm" }],
    provenance: {
      via: { lane: "on_device", model: "fern-v1" },
      cost: { costMicros: 5 },
      at: "2026-11-24T09:00:00.000Z",
    },
  });
  if (saved.status !== "ok") throw new Error("expected the traits to be saved");
  const done = await confirmSpecies(ctx, { opId: `${op}-confirm`, specimenId: id, taxonId: taxon, rank: "species" });
  if (done.status !== "ok") throw new Error("expected the specimen to be confirmed");
  return id;
}

async function csvOf(ctx: Ctx, fileRef: string): Promise<string> {
  const body = await ctx.files.get(fileRef as never);
  if (body.status !== "ok") throw new Error("expected the file to be readable");
  return new TextDecoder().decode(body.value);
}

describe("exportDarwinCore", () => {
  it("a confirmed specimen becomes one row with the twelve columns", async () => {
    const ctx = moduleContext("records", doubles());
    const log = await logId(ctx, "op-1");
    const id = await confirmed(ctx, log, "op-1", "taxon-oak", false, false);
    const result = await exportDarwinCore(ctx, { opId: "op-dwc", dayLogId: log, keepCoordinates: false });
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    const text = await csvOf(ctx, result.value.fileRef);
    const lines = text.split("\n");
    expect(lines[0]).toBe(HEADER);
    expect(lines[1]).toBe(
      `${id},HumanObservation,2026-11-24,Quercus robur,species,Fagaceae,,,,`
      + "botanist,verified by the observer,0",
    );
    expect(result.value.emptyFields).toEqual([
      "decimalLatitude",
      "decimalLongitude",
      "coordinateUncertaintyInMeters",
    ]);
  });

  it("coordinates are given as the cell centre with an uncertainty when kept and not sensitive", async () => {
    const ctx = moduleContext("records", doubles());
    const log = await logId(ctx, "op-1");
    await confirmed(ctx, log, "op-1", "taxon-oak", false, true);
    const result = await exportDarwinCore(ctx, { opId: "op-dwc", dayLogId: log, keepCoordinates: true });
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    const text = await csvOf(ctx, result.value.fileRef);
    expect(text).toContain(",-44.999500,-156.999500,80,botanist,");
    expect(result.value.emptyFields).toEqual([]);
  });

  it("a sensitive specimen has no coordinates", async () => {
    const ctx = moduleContext("records", doubles());
    const log = await logId(ctx, "op-1");
    await confirmed(ctx, log, "op-1", "taxon-oak", true, false);
    const result = await exportDarwinCore(ctx, { opId: "op-dwc", dayLogId: log, keepCoordinates: true });
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.value.emptyFields).toEqual([
      "decimalLatitude",
      "decimalLongitude",
      "coordinateUncertaintyInMeters",
    ]);
  });

  it("keepCoordinates false lists the three coordinate columns as empty", async () => {
    const ctx = moduleContext("records", doubles());
    const log = await logId(ctx, "op-1");
    await confirmed(ctx, log, "op-1", "taxon-oak", false, false);
    const result = await exportDarwinCore(ctx, { opId: "op-dwc", dayLogId: log, keepCoordinates: false });
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.value.emptyFields).toEqual([
      "decimalLatitude",
      "decimalLongitude",
      "coordinateUncertaintyInMeters",
    ]);
  });

  it("a value with a comma is quoted", async () => {
    const ctx = moduleContext("records", doubles());
    const log = await logId(ctx, "op-1");
    await confirmed(ctx, log, "op-1", "taxon-comma", false, false);
    const result = await exportDarwinCore(ctx, { opId: "op-dwc", dayLogId: log, keepCoordinates: false });
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    const text = await csvOf(ctx, result.value.fileRef);
    expect(text).toContain('"Quercus, robur"');
  });

  it("a received record keeps coordinates from its stored cell", async () => {
    const places = createContractDouble(placesContract);
    places.operations.coarse_point = async () =>
      err(makeError({
        class: "not_found",
        code: "places.not_found",
        userMessage: "No cell on this device.",
        operatorDetail: "places.not_found",
        retryable: false,
      }));
    const ctx = moduleContext("records", { places });
    const document: SyncDocumentValue = {
      format: "herbarium-sync",
      version: 1,
      syncKey: "key-1",
      revision: 4,
      dayLog: { syncKey: "log-1", name: "Walk", placeName: "", day: "2026-11-24T09:00:00.000Z" },
      specimen: {
        createdAt: "2026-11-24T09:00:00.000Z", state: "confirmed", sensitive: false,
        cloudAllowed: true, lane: "in_cloud", name: "Quercus robur", rank: "species",
        taxonId: "taxon-oak", family: "Fagaceae", tieResolved: false,
        tieLane: "", rejectNote: "", photoCount: 0,
      },
      photos: [],
      traits: [],
      confirmations: [],
      cell: "g100:45000:23000",
      credits: [],
    };
    await applyDocument(ctx, document);
    const logs = await ctx.db.select("day_log", {});
    if (logs.status !== "ok" || logs.value[0] === undefined) throw new Error("expected the log");
    const result = await exportDarwinCore(
      ctx, { opId: "op-dwc", dayLogId: String(logs.value[0]["id"]), keepCoordinates: true },
    );
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    const text = await csvOf(ctx, result.value.fileRef);
    expect(text).toContain(",-44.999500,-156.999500,80,botanist,");
    expect(result.value.emptyFields).toEqual([]);
  });

  it("an unknown day-log is not_found", async () => {
    const ctx = moduleContext("records", doubles());
    const result = await exportDarwinCore(ctx, { opId: "op-dwc", dayLogId: "id-1", keepCoordinates: true });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("records.not_found");
  });
});
