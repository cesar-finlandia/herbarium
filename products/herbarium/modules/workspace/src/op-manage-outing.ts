import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as recordsContract } from "../../records/contract/index.js";
import { mapDownstream } from "./common.js";
import type { In, Out } from "./types.js";

export async function manageOuting(
  ctx: ModuleContext,
  input: In<"manage_outing">,
): Promise<Result<Out<"manage_outing">>> {
  const records = ctx.client(recordsContract);
  if (input.targets !== undefined) {
    const sheet = await records.set_outing_sheet({
      opId: input.opId,
      dayLogId: input.dayLogId,
      targets: input.targets,
    });
    if (isErr(sheet)) return mapDownstream(sheet);
  }
  const progress = await records.outing_progress({
    dayLogId: input.dayLogId,
  });
  if (isErr(progress)) return mapDownstream(progress);
  const milestones = await records.derive_milestones({
    dayLogId: input.dayLogId,
  });
  if (isErr(milestones)) return mapDownstream(milestones);
  return ok({
    confirmed: progress.value.confirmed,
    total: progress.value.total,
    open: progress.value.open,
    milestones: milestones.value.milestones,
  });
}
