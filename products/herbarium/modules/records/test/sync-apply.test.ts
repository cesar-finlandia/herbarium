import { describe, expect, it } from "vitest";
import { applyDocument } from "../src/sync-apply.js";
import type { SyncDocumentValue } from "../src/sync-document.js";
import { moduleContext } from "./support/context.js";

type Ctx = ReturnType<typeof moduleContext>;

function doc(patch: Partial<SyncDocumentValue> = {}): SyncDocumentValue {
  return {
    format: "herbarium-sync",
    version: 1,
    syncKey: "key-1",
    revision: 1,
    dayLog: { syncKey: "log-1", name: "Walk", placeName: "Fells", day: "2026-11-24T09:00:00.000Z" },
    specimen: {
      createdAt: "2026-11-24T09:00:00.000Z", state: "confirmed", sensitive: false,
      cloudAllowed: true, lane: "in_cloud", name: "Quercus robur", rank: "species",
      taxonId: "taxon-oak", family: "Fagaceae", tieResolved: false,
      tieLane: "", rejectNote: "", photoCount: 1,
    },
    photos: [{ ref: "photo-1", organ: "leaf", width: 800, height: 600 }],
    traits: [{
      trait: "leaf.length", value: "5", unit: "cm", lane: "in_cloud",
      model: "fern-v1", costMicros: 5, callId: "call-1", at: "2026-11-24T09:00:00.000Z",
    }],
    confirmations: [{
      taxonId: "taxon-oak", rank: "species",
      name: "Quercus robur", family: "Fagaceae", at: "2026-11-24T09:00:00.000Z",
    }],
    cell: "g100:45000:23000",
    credits: ["Oak key by A. Uthor."],
    ...patch,
  };
}

async function rows(ctx: Ctx, entity: string): Promise<Record<string, unknown>[]> {
  const found = await ctx.db.select(entity, {});
  if (found.status !== "ok") throw new Error(`expected ${entity} to be readable`);
  return found.value;
}

describe("applyDocument", () => {
  it("a new document creates the day-log and the specimen with its lanes", async () => {
    const ctx = moduleContext("records");
    await applyDocument(ctx, doc());
    const logs = await rows(ctx, "day_log");
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      name: "Walk", place_name: "Fells", day: "2026-11-24T09:00:00.000Z",
      specimen_count: 1, sync_key: "log-1", op_id: "sync:log-1",
    });
    const specimens = await rows(ctx, "specimen");
    expect(specimens).toHaveLength(1);
    expect(specimens[0]).toMatchObject({
      day_log_id: logs[0]?.["id"], state: "confirmed", sensitive: false,
      cloud_allowed: true, lane: "in_cloud", name: "Quercus robur", rank: "species",
      taxon_id: "taxon-oak", family: "Fagaceae", tie_resolved: false, tie_lane: "",
      reject_note: "", photo_count: 1, revision: 1, cell: "g100:45000:23000",
      credits: JSON.stringify(["Oak key by A. Uthor."]),
      created_at: "2026-11-24T09:00:00.000Z",
      last_save_op: "", op_id: "sync:key-1", sync_key: "key-1",
    });
    expect(await rows(ctx, "photo")).toMatchObject([{
      specimen_id: specimens[0]?.["id"], ref: "photo-1", organ: "leaf",
      width: 800, height: 600, stripped_count: 0, op_id: "sync:key-1",
    }]);
    expect(await rows(ctx, "trait_record")).toMatchObject([{
      trait: "leaf.length", value: "5", unit: "cm", lane: "in_cloud",
      model: "fern-v1", cost_micros: 5, call_id: "call-1", op_id: "sync:key-1",
    }]);
    expect(await rows(ctx, "confirmation")).toMatchObject([{
      taxon_id: "taxon-oak", rank: "species",
      name: "Quercus robur", family: "Fagaceae", op_id: "sync:key-1",
    }]);
  });

  it("the same document applied twice changes nothing", async () => {
    const ctx = moduleContext("records");
    await applyDocument(ctx, doc());
    const calm = (entries: Record<string, unknown>[]): Record<string, unknown>[] =>
      entries.map(({ id, tenant_id, created_at, updated_at, ...kept }) => kept);
    const before = {
      logs: calm(await rows(ctx, "day_log")),
      specimens: calm(await rows(ctx, "specimen")),
      photos: calm(await rows(ctx, "photo")),
      traits: calm(await rows(ctx, "trait_record")),
      confirmations: calm(await rows(ctx, "confirmation")),
    };
    await applyDocument(ctx, doc());
    expect(calm(await rows(ctx, "day_log"))).toEqual(before.logs);
    expect(calm(await rows(ctx, "specimen"))).toEqual(before.specimens);
    expect(calm(await rows(ctx, "photo"))).toEqual(before.photos);
    expect(calm(await rows(ctx, "trait_record"))).toEqual(before.traits);
    expect(calm(await rows(ctx, "confirmation"))).toEqual(before.confirmations);
  });

  it("a newer document replaces traits and confirmations", async () => {
    const ctx = moduleContext("records");
    await applyDocument(ctx, doc());
    const next = doc({
      revision: 2,
      traits: [{
        trait: "petal.color", value: "white", unit: "", lane: "in_cloud",
        model: "fern-v2", costMicros: 9, callId: "call-2", at: "2026-11-25T09:00:00.000Z",
      }],
      confirmations: [{
        taxonId: "taxon-pine", rank: "species",
        name: "Pinus sylvestris", family: "Pinaceae", at: "2026-11-25T09:00:00.000Z",
      }],
      cell: "g100:45001:23001",
      credits: ["Pine key by B. Otany."],
    });
    await applyDocument(ctx, next);
    expect(await rows(ctx, "specimen")).toMatchObject([{ revision: 2, cell: "g100:45001:23001" }]);
    expect(await rows(ctx, "trait_record")).toMatchObject([{ trait: "petal.color", cost_micros: 9 }]);
    expect((await rows(ctx, "trait_record"))).toHaveLength(1);
    expect(await rows(ctx, "confirmation")).toMatchObject([{ taxon_id: "taxon-pine" }]);
    expect((await rows(ctx, "confirmation"))).toHaveLength(1);
    expect((await rows(ctx, "day_log"))[0]?.["specimen_count"]).toBe(1);
  });

  it("created_at is the document's, not the insert time", async () => {
    const ctx = moduleContext("records");
    const written = doc({
      specimen: { ...doc().specimen, createdAt: "2020-05-05T05:05:05.000Z" },
    });
    await applyDocument(ctx, written);
    expect((await rows(ctx, "specimen"))[0]?.["created_at"]).toBe("2020-05-05T05:05:05.000Z");
  });

  it("a sensitive document keeps the photograph rows of this device", async () => {
    const ctx = moduleContext("records");
    await applyDocument(ctx, doc());
    const sensitive = doc({
      revision: 2,
      photos: [],
      specimen: { ...doc().specimen, sensitive: true },
    });
    await applyDocument(ctx, sensitive);
    expect((await rows(ctx, "specimen"))[0]?.["sensitive"]).toBe(true);
    expect(await rows(ctx, "photo")).toMatchObject([{ ref: "photo-1", organ: "leaf" }]);
  });
});
