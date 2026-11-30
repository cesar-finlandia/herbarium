import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as circleContract } from "../../circle/contract/index.js";
import { contract as recordsContract } from "../../records/contract/index.js";
import { circleFailure, dayRefOf } from "./circle-keys.js";
import { mapDownstream, missing, refuse } from "./common.js";
import type { In, Out } from "./types.js";

export async function shareRecord(
  ctx: ModuleContext,
  input: In<"share_record">,
): Promise<Result<Out<"share_record">>> {
  const record = await ctx.client(recordsContract).get_record({ specimenId: input.specimenId });
  if (isErr(record)) return mapDownstream(record);
  if (record.value.keys === undefined) return refuse("the record has no key");
  const ref = await dayRefOf(ctx, record.value.detail.head.ref.dayLogId);
  if (isErr(ref)) return ref;
  if (ref.value === null) return missing("day_log");
  const sensitive = record.value.detail.head.status.flags.sensitive;
  const published = await ctx.client(circleContract).publish_record({
    opId: input.opId,
    dayLog: ref.value,
    record: { key: record.value.keys.record, status: record.value.detail.head.status },
    traits: record.value.detail.body.traits,
    photos: sensitive ? [] : input.photos,
    ...(input.licence === undefined ? {} : { licence: input.licence }),
  });
  if (isErr(published)) return circleFailure(published);
  return ok({
    recordKey: record.value.keys.record,
    revision: published.value.revision,
    photos: published.value.photos,
  });
}
