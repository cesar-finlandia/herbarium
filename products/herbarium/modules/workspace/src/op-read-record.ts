import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as circleContract } from "../../circle/contract/index.js";
import { contract as recordsContract } from "../../records/contract/index.js";
import { mapDownstream } from "./common.js";
import type { In, Out } from "./types.js";

export async function readRecord(
  ctx: ModuleContext,
  input: In<"read_record">,
): Promise<Result<Out<"read_record">>> {
  const record = await ctx.client(recordsContract).get_record({ specimenId: input.specimenId });
  if (isErr(record)) return mapDownstream(record);
  const timeline = await ctx.client(circleContract).activity_timeline({
    specimenId: record.value.keys?.record ?? input.specimenId,
    limit: 50,
  });
  const extra = isErr(timeline) ? [] : timeline.value.items;
  const activity = [...record.value.events, ...extra]
    .sort((a, b) => (a.who.at < b.who.at ? -1 : a.who.at > b.who.at ? 1 : 0))
    .slice(0, 50);
  return ok({ detail: record.value.detail, activity });
}
