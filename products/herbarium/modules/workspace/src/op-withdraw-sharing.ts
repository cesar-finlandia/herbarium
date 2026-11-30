import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as circleContract } from "../../circle/contract/index.js";
import { dayRefOf, circleFailure } from "./circle-keys.js";
import { missing } from "./common.js";
import type { In, Out } from "./types.js";

export async function withdrawSharing(
  ctx: ModuleContext,
  input: In<"withdraw_sharing">,
): Promise<Result<Out<"withdraw_sharing">>> {
  let dayLogKey: string | undefined;
  if (input.dayLogId !== undefined) {
    const ref = await dayRefOf(ctx, input.dayLogId);
    if (isErr(ref)) return ref;
    if (ref.value === null) return missing("day_log");
    dayLogKey = ref.value.key;
  }
  const withdrawn = await ctx.client(circleContract).withdraw_shared(
    dayLogKey === undefined ? { opId: input.opId } : { opId: input.opId, dayLogKey },
  );
  if (isErr(withdrawn)) return circleFailure(withdrawn);
  return ok({ removed: withdrawn.value.removed });
}
