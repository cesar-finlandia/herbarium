import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { missing } from "./common.js";
import { specimenHead } from "./head.js";
import { recordEvents, recordLineage, recordPhotos, recordTraits } from "./op-get-record-steps.js";
import { syncKeyOf } from "./sync-document.js";
import type { In, Out } from "./types.js";

export async function getRecord(
  ctx: ModuleContext,
  input: In<"get_record">,
): Promise<Result<Out<"get_record">>> {
  const found = await ctx.db.select("specimen", { id: input.specimenId });
  if (found.status !== "ok") throw new Error("records.db: select failed");
  const specimen = found.value[0];
  if (specimen === undefined) return missing("specimen");
  const photos = await ctx.db.select("photo", { specimen_id: input.specimenId });
  if (photos.status !== "ok") throw new Error("records.db: select failed");
  const traits = await ctx.db.select("trait_record", { specimen_id: input.specimenId });
  if (traits.status !== "ok") throw new Error("records.db: select failed");
  const confs = await ctx.db.select("confirmation", { specimen_id: input.specimenId });
  if (confs.status !== "ok") throw new Error("records.db: select failed");
  const note = String(specimen["reject_note"] ?? "");
  const record = await syncKeyOf(ctx, "specimen", specimen);
  const logs = await ctx.db.select("day_log", { id: specimen["day_log_id"] });
  if (logs.status !== "ok") throw new Error("records.db: select failed");
  const log = logs.value[0];
  return ok({
    ...(log === undefined
      ? {}
      : { keys: { record, dayLog: await syncKeyOf(ctx, "day_log", log) } }),
    ...newestProvenance(traits.value),
    detail: {
      head: specimenHead(specimen as Record<string, unknown>),
      body: {
        photos: recordPhotos(photos.value),
        traits: recordTraits(traits.value),
        lineage: recordLineage(specimen as Record<string, unknown>),
      },
      ...(note === "" ? {} : { note }),
    },
    events: recordEvents(input.specimenId, traits.value, confs.value).slice(0, 50),
  });
}

function newestProvenance(rows: Record<string, unknown>[]): Pick<Out<"get_record">, "provenance"> {
  if (rows.length === 0) return {};
  const ordered = [...rows].sort((a, b) => (String(a["at"]) < String(b["at"]) ? -1 : 1));
  const row = ordered[ordered.length - 1] as Record<string, unknown>;
  const callId = String(row["call_id"] ?? "");
  return {
    provenance: {
      via: { lane: row["lane"] as "on_device" | "in_cloud", model: String(row["model"]) },
      cost: { costMicros: Number(row["cost_micros"]), ...(callId === "" ? {} : { callId }) },
      at: String(row["at"]),
    },
  };
}
