import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr } from "@fp/kernel";
import { contract as recordsContract } from "../../records/contract/index.js";
import { mapDownstream, storeUnavailable } from "./common.js";
import type { In, Out } from "./types.js";

export async function syncRecords(
  ctx: ModuleContext,
  input: In<"sync_records">,
): Promise<Result<Out<"sync_records">>> {
  const queued: { opId: string; limit?: number } = { opId: input.opId };
  if (input.limit !== undefined) queued.limit = input.limit;
  const synced = await ctx.client(recordsContract).sync_with_store(queued);
  if (isErr(synced)) {
    if (synced.error.class === "upstream_unavailable") return storeUnavailable(synced.error);
    return mapDownstream(synced);
  }
  return synced;
}
