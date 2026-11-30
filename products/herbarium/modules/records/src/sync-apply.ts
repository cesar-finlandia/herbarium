import type { ModuleContext } from "@fp/contract";
import type { SyncDocumentValue } from "./sync-document.js";

async function applyDayLog(ctx: ModuleContext, doc: SyncDocumentValue): Promise<string> {
  const logs = await ctx.db.select("day_log", { sync_key: doc.dayLog.syncKey });
  if (logs.status !== "ok") throw new Error("records.db: apply failed");
  const log = logs.value[0];
  if (log !== undefined) return String(log["id"]);
  const made = await ctx.db.insert("day_log", {
    name: doc.dayLog.name, place_name: doc.dayLog.placeName, day: doc.dayLog.day,
    specimen_count: 0, op_id: `sync:${doc.dayLog.syncKey}`, sync_key: doc.dayLog.syncKey,
  });
  if (made.status !== "ok") throw new Error("records.db: apply failed");
  return made.value.id;
}

function specimenRow(doc: SyncDocumentValue, logId: string): Record<string, unknown> {
  return {
    day_log_id: logId, state: doc.specimen.state, sensitive: doc.specimen.sensitive,
    cloud_allowed: doc.specimen.cloudAllowed, lane: doc.specimen.lane, name: doc.specimen.name,
    rank: doc.specimen.rank, taxon_id: doc.specimen.taxonId, family: doc.specimen.family,
    tie_resolved: doc.specimen.tieResolved, tie_lane: doc.specimen.tieLane,
    reject_note: doc.specimen.rejectNote, photo_count: doc.specimen.photoCount,
    revision: doc.revision, cell: doc.cell, credits: JSON.stringify(doc.credits),
  };
}

async function bumpCount(ctx: ModuleContext, logId: string): Promise<void> {
  const logs = await ctx.db.select("day_log", { id: logId });
  if (logs.status !== "ok") throw new Error("records.db: apply failed");
  const log = logs.value[0];
  if (log === undefined) throw new Error("records.db: apply failed");
  const count = Number(log["specimen_count"]) + 1;
  const kept = await ctx.db.update("day_log", { id: logId }, { specimen_count: count });
  if (kept.status !== "ok") throw new Error("records.db: apply failed");
}

async function insertSpecimen(
  ctx: ModuleContext, doc: SyncDocumentValue, logId: string,
): Promise<string> {
  const made = await ctx.db.insert("specimen", {
    ...specimenRow(doc, logId), last_save_op: "", sync_key: doc.syncKey,
    op_id: `sync:${doc.syncKey}`,
  });
  if (made.status !== "ok") throw new Error("records.db: apply failed");
  const stamped = await ctx.db.update("specimen", { id: made.value.id }, {
    created_at: doc.specimen.createdAt,
  });
  if (stamped.status !== "ok") throw new Error("records.db: apply failed");
  await bumpCount(ctx, logId);
  return made.value.id;
}

async function applySpecimen(
  ctx: ModuleContext, doc: SyncDocumentValue, logId: string,
): Promise<string> {
  const found = await ctx.db.select("specimen", { sync_key: doc.syncKey });
  if (found.status !== "ok") throw new Error("records.db: apply failed");
  const current = found.value[0];
  if (current === undefined) return insertSpecimen(ctx, doc, logId);
  const id = String(current["id"]);
  const kept = await ctx.db.update("specimen", { id }, {
    ...specimenRow(doc, logId), created_at: doc.specimen.createdAt,
  });
  if (kept.status !== "ok") throw new Error("records.db: apply failed");
  return id;
}

async function insertLinked(
  ctx: ModuleContext, entity: string, row: Record<string, unknown>,
): Promise<void> {
  const made = await ctx.db.insert(entity, row);
  if (made.status !== "ok") throw new Error("records.db: apply failed");
}

export async function applyDocument(ctx: ModuleContext, doc: SyncDocumentValue): Promise<void> {
  const logId = await applyDayLog(ctx, doc);
  const id = await applySpecimen(ctx, doc, logId);
  const tag = `sync:${doc.syncKey}`;
  const keepPhotos = doc.photos.length === 0 && doc.specimen.sensitive === true;
  if (!keepPhotos) {
    const cleared = await ctx.db.delete("photo", { specimen_id: id });
    if (cleared.status !== "ok") throw new Error("records.db: apply failed");
    for (const photo of doc.photos) {
      await insertLinked(ctx, "photo", {
        specimen_id: id, ref: photo.ref, organ: photo.organ,
        width: photo.width, height: photo.height, stripped_count: 0, op_id: tag,
      });
    }
  }
  const sweptTraits = await ctx.db.delete("trait_record", { specimen_id: id });
  if (sweptTraits.status !== "ok") throw new Error("records.db: apply failed");
  for (const trait of doc.traits) {
    await insertLinked(ctx, "trait_record", {
      specimen_id: id, trait: trait.trait, value: trait.value, unit: trait.unit,
      lane: trait.lane, model: trait.model, cost_micros: trait.costMicros,
      call_id: trait.callId, at: trait.at, op_id: tag,
    });
  }
  const sweptConfs = await ctx.db.delete("confirmation", { specimen_id: id });
  if (sweptConfs.status !== "ok") throw new Error("records.db: apply failed");
  for (const entry of doc.confirmations) {
    await insertLinked(ctx, "confirmation", {
      specimen_id: id, taxon_id: entry.taxonId, rank: entry.rank,
      name: entry.name, family: entry.family, at: entry.at, op_id: tag,
    });
  }
}
