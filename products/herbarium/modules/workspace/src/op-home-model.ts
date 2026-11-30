import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as circleContract } from "../../circle/contract/index.js";
import { contract as recordsContract } from "../../records/contract/index.js";
import { contract as runsContract } from "../../runs/contract/index.js";
import { mapDownstream } from "./common.js";
import type { In, Out } from "./types.js";

export async function homeModel(
  ctx: ModuleContext,
  input: In<"home_model">,
): Promise<Result<Out<"home_model">>> {
  const records = ctx.client(recordsContract);
  const scope = input.dayLogId === undefined ? {} : { dayLogId: input.dayLogId };
  const counts = await records.record_counts(scope);
  if (isErr(counts)) return mapDownstream(counts);
  const confirmed = await records.list_records({ ...scope, state: "confirmed", limit: 50 });
  if (isErr(confirmed)) return mapDownstream(confirmed);
  const all = await records.list_records({ ...scope, limit: 50 });
  if (isErr(all)) return mapDownstream(all);
  const cloud = await ctx.client(runsContract).lane_compare({ days: 90 });
  if (isErr(cloud)) return mapDownstream(cloud);
  const timeline = await ctx.client(circleContract).activity_timeline({ ...scope, limit: 5 });
  const activity = isErr(timeline) ? [] : timeline.value.items;
  const offline = Math.max(0, counts.value.tiesResolved - cloud.value.cloudCalls);
  return ok({
    confirmed: confirmed.value.items.length,
    total: counts.value.records,
    tiesResolvedOffline: offline,
    latest: all.value.items.slice(0, 5),
    activity,
  });
}
