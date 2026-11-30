import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { ok } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { contract as placesContract } from "../../places/contract/index.js";
import { addSpecimen } from "../src/op-add-specimen.js";
import { attachPhoto } from "../src/op-attach-photo.js";
import { confirmSpecies } from "../src/op-confirm-species.js";
import { createDayLog } from "../src/op-create-day-log.js";
import { getRecord } from "../src/op-get-record.js";
import { rejectWithNote } from "../src/op-reject-with-note.js";
import { saveTraits } from "../src/op-save-traits.js";
import { moduleContext } from "./support/context.js";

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
        credits: [],
      },
    });
  const places = createContractDouble(placesContract);
  places.operations.sensitive_policy = async () =>
    ok({ keepCoordinates: true, allowCloud: true, shareCoordinates: true });
  places.operations.strip_exif_rules = async () => ok({ location: "stripped", fields: ["gps"] });
  return { keys, places };
}

type Ctx = ReturnType<typeof moduleContext>;

async function specId(ctx: Ctx, op: string): Promise<string> {
  const log = await createDayLog(ctx, { opId: `${op}-day`, name: "Walk", day: "2026-11-24T09:00:00.000Z" });
  if (log.status !== "ok") throw new Error("expected the day-log to be created");
  const added = await addSpecimen(ctx, { opId: `${op}-add`, dayLogId: log.value.dayLog.id, sensitive: false });
  if (added.status !== "ok") throw new Error("expected the specimen to be added");
  return added.value.specimen.id;
}

async function traitRow(ctx: Ctx, id: string, at: string, lane: string): Promise<void> {
  const made = await ctx.db.insert("trait_record", {
    specimen_id: id,
    trait: "leaf.length",
    value: "5",
    unit: "cm",
    lane,
    model: "fern-v1",
    cost_micros: 5,
    call_id: "",
    at,
  });
  if (made.status !== "ok") throw new Error("expected the trait row to be inserted");
}

describe("getRecord", () => {
  it("a confirmed record has photos, traits, lineage and two kinds of events", async () => {
    const ctx = moduleContext("records", doubles());
    const id = await specId(ctx, "op-1");
    const photo = await attachPhoto(ctx, {
      opId: "op-photo",
      specimenId: id,
      photo: { ref: "photo-1", organ: "leaf", size: { width: 800, height: 600 } },
    });
    if (photo.status !== "ok") throw new Error("expected the photo to be attached");
    const saved = await saveTraits(ctx, {
      opId: "op-traits",
      specimenId: id,
      traits: [{ trait: "leaf.length", value: "5", unit: "cm" }],
      provenance: {
        via: { lane: "on_device", model: "fern-v1" },
        cost: { costMicros: 5 },
        at: "2026-11-24T09:00:00.000Z",
      },
    });
    if (saved.status !== "ok") throw new Error("expected the traits to be saved");
    const done = await confirmSpecies(ctx, { opId: "op-confirm", specimenId: id, taxonId: "taxon-oak", rank: "species" });
    if (done.status !== "ok") throw new Error("expected the specimen to be confirmed");
    const result = await getRecord(ctx, { specimenId: id });
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.value.detail.head.id).toBe(id);
    expect(result.value.detail.body.photos).toEqual([{
      id: photo.value.photoId,
      ref: "photo-1",
      meta: { organ: "leaf", size: { width: 800, height: 600 } },
    }]);
    expect(result.value.detail.body.traits).toEqual([{ trait: "leaf.length", value: "5", unit: "cm" }]);
    expect(result.value.detail.body.lineage).toEqual(["Fagaceae", "Quercus"]);
    expect(result.value.detail.note).toBeUndefined();
    expect(result.value.events.map((event) => event.who.kind)).toEqual(["agent", "confirmation"]);
    expect(result.value.events[0]?.what.text).toBe("Read 1 traits on the device; cost 5 micro-units.");
    expect(result.value.events[1]?.what.text).toBe("Confirmed Quercus robur at species.");
  });

  it("a rejected record has its note", async () => {
    const ctx = moduleContext("records", doubles());
    const id = await specId(ctx, "op-1");
    const rejected = await rejectWithNote(ctx, { opId: "op-reject", specimenId: id, note: "Too blurry." });
    if (rejected.status !== "ok") throw new Error("expected the specimen to be rejected");
    const result = await getRecord(ctx, { specimenId: id });
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.value.detail.note).toBe("Too blurry.");
    expect(result.value.detail.body.lineage).toEqual([]);
  });

  it("a draft has no traits and no events", async () => {
    const ctx = moduleContext("records", doubles());
    const id = await specId(ctx, "op-1");
    const result = await getRecord(ctx, { specimenId: id });
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.value.detail.body.traits).toEqual([]);
    expect(result.value.detail.body.lineage).toEqual([]);
    expect(result.value.detail.note).toBeUndefined();
    expect(result.value.events).toEqual([]);
  });

  it("events are sorted by time", async () => {
    const ctx = moduleContext("records", doubles());
    const id = await specId(ctx, "op-1");
    await traitRow(ctx, id, "2026-03-01T09:00:00.000Z", "on_device");
    await traitRow(ctx, id, "2026-01-01T09:00:00.000Z", "in_cloud");
    await ctx.db.update("specimen", { id }, { state: "confirmed", name: "Quercus robur", rank: "species" });
    const direct = await ctx.db.insert("confirmation", {
      specimen_id: id,
      taxon_id: "taxon-oak",
      rank: "species",
      name: "Quercus robur",
      family: "Fagaceae",
      at: "2026-06-01T09:00:00.000Z",
      op_id: "op-confirm-2",
    });
    if (direct.status !== "ok") throw new Error("expected the confirmation to be inserted");
    const result = await getRecord(ctx, { specimenId: id });
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.value.events.map((event) => event.who.at)).toEqual([
      "2026-01-01T09:00:00.000Z",
      "2026-03-01T09:00:00.000Z",
      "2026-06-01T09:00:00.000Z",
    ]);
    expect(result.value.events[1]?.what.text).toContain("on the device");
  });

  it("an unknown specimen is not_found", async () => {
    const ctx = moduleContext("records", doubles());
    const result = await getRecord(ctx, { specimenId: "id-1" });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("records.not_found");
  });

  it("the answer carries the stored cross-device keys", async () => {
    const ctx = moduleContext("records", doubles());
    const id = await specId(ctx, "op-1");
    const first = await getRecord(ctx, { specimenId: id });
    const second = await getRecord(ctx, { specimenId: id });
    expect(second).toEqual(first);
    if (first.status !== "ok") throw new Error("expected the record to be found");
    expect(first.value.keys?.record).toMatch(/^[0-9a-f-]{36}$/);
    expect(first.value.keys?.dayLog).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("a row without a key receives one once", async () => {
    const ctx = moduleContext("records", doubles());
    const id = await specId(ctx, "op-1");
    await ctx.db.update("specimen", { id }, { sync_key: "" });
    const head = await getRecord(ctx, { specimenId: id });
    if (head.status !== "ok") throw new Error("expected the record to be found");
    const stored = await ctx.db.select("specimen", { id });
    if (stored.status !== "ok") throw new Error("expected the row to be read");
    const key = String(stored.value[0]?.["sync_key"] ?? "");
    expect(head.value.keys?.record).toBe(key);
    expect(key).not.toBe("");
    await getRecord(ctx, { specimenId: id });
    const again = await ctx.db.select("specimen", { id });
    if (again.status !== "ok") throw new Error("expected the row to be read");
    expect(String(again.value[0]?.["sync_key"] ?? "")).toBe(key);
  });

  it("the provenance is that of the newest reading", async () => {
    const ctx = moduleContext("records", doubles());
    const id = await specId(ctx, "op-1");
    await traitRow(ctx, id, "2026-01-01T09:00:00.000Z", "in_cloud");
    const made = await ctx.db.insert("trait_record", {
      specimen_id: id,
      trait: "leaf.length",
      value: "6",
      unit: "cm",
      lane: "on_device",
      model: "fern-v1",
      cost_micros: 7,
      call_id: "call-9",
      at: "2026-03-01T09:00:00.000Z",
    });
    if (made.status !== "ok") throw new Error("expected the trait row to be inserted");
    const result = await getRecord(ctx, { specimenId: id });
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.value.provenance).toEqual({
      via: { lane: "on_device", model: "fern-v1" },
      cost: { costMicros: 7, callId: "call-9" },
      at: "2026-03-01T09:00:00.000Z",
    });
  });
});
