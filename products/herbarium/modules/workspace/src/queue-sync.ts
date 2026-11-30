import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as recordsContract } from "../../records/contract/index.js";
import { mapDownstream } from "./common.js";

export async function queueSync(
  ctx: ModuleContext,
  opId: string,
  specimenId: string,
): Promise<Result<{ queued: true }>> {
  const queued = await ctx.client(recordsContract).queue_pending_sync({
    opId: `${opId}:q`,
    specimenId,
  });
  if (isErr(queued)) return mapDownstream(queued);
  return ok({ queued: true as const });
}
