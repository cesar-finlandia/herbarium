import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr } from "@fp/kernel";
import { contract as recordsContract } from "../../records/contract/index.js";
import { mapDownstream } from "./common.js";
import { queueSync } from "./queue-sync.js";
import type { In, Out } from "./types.js";

export async function rejectRecord(
  ctx: ModuleContext,
  input: In<"reject_record">,
): Promise<Result<Out<"reject_record">>> {
  const rejected = await ctx.client(recordsContract).reject_with_note({
    opId: input.opId,
    specimenId: input.specimenId,
    note: input.note,
  });
  if (isErr(rejected)) return mapDownstream(rejected);
  const queued = await queueSync(ctx, input.opId, input.specimenId);
  if (isErr(queued)) return queued;
  return rejected;
}
