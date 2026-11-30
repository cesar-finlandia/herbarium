import type { ModuleContext } from "@fp/contract";
import { contract as placesContract } from "../../places/contract/index.js";
import { contract as recordsContract } from "../../records/contract/index.js";
import { isErr, ok } from "@fp/kernel";
import { mapDownstream } from "./common.js";
import { queueSync } from "./queue-sync.js";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";

export async function storePhotos(
  ctx: ModuleContext,
  specimenId: string,
  input: In<"capture_specimen">,
): Promise<Result<{ stored: number }>> {
  const records = ctx.client(recordsContract);
  for (let i = 0; i < input.photos.length; i += 1) {
    const photo = input.photos[i];
    if (photo === undefined) continue;
    const attached = await records.attach_photo({
      opId: `${input.opId}:p${i}`,
      specimenId,
      photo,
    });
    if (isErr(attached)) return mapDownstream(attached);
  }
  return { status: "ok", value: { stored: input.photos.length } };
}

export async function finishCapture(
  ctx: ModuleContext,
  done: { opId: string; specimenId: string; sensitive: boolean; pointed: boolean },
): Promise<Result<Out<"capture_specimen">>> {
  const records = ctx.client(recordsContract);
  const record = await records.get_record({ specimenId: done.specimenId });
  if (isErr(record)) return record;
  // Queue the specimen for the next sync_records run. Without this call
  // nothing is ever queued and sync_records honestly answers sent 0.
  const queued = await queueSync(ctx, done.opId, done.specimenId);
  if (isErr(queued)) return queued;
  return ok({
    specimen: record.value.detail.head,
    withheld: done.sensitive && done.pointed,
  });
}

export async function storePoint(
  ctx: ModuleContext,
  point: {
    opId: string;
    specimenId: string;
    sensitive: boolean;
    latE5: number;
    lonE5: number;
    dayLogId: string;
  },
): Promise<Result<{ cell: string }>> {
  const places = ctx.client(placesContract);
  const pinned = await places.place_specimen({
    opId: `${point.opId}:pin`,
    specimenId: point.specimenId,
    sensitive: point.sensitive,
    latE5: point.latE5,
    lonE5: point.lonE5,
    dayLogId: point.dayLogId,
    state: "draft",
  });
  if (isErr(pinned)) return mapDownstream(pinned);
  return { status: "ok", value: { cell: pinned.value.cell } };
}
