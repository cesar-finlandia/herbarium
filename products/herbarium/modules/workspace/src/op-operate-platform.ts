import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as settingsContract } from "../../settings/contract/index.js";
import { mapDownstream, refuse } from "./common.js";
import type { In, Out } from "./types.js";

export async function operatePlatform(
  ctx: ModuleContext,
  input: In<"operate_platform">,
): Promise<Result<Out<"operate_platform">>> {
  if ((input.flag === undefined) !== (input.value === undefined)) {
    return refuse("flag and value come together");
  }
  const settings = ctx.client(settingsContract);
  if (input.flag !== undefined && input.value !== undefined) {
    const set = await settings.set_operator_flag({
      opId: input.opId,
      flag: input.flag,
      value: input.value,
    });
    if (isErr(set)) return mapDownstream(set);
  }
  const spend = await settings.spend_summary({ days: 7 });
  if (isErr(spend)) return mapDownstream(spend);
  const flags = await settings.operator_flags({});
  if (isErr(flags)) return mapDownstream(flags);
  return ok({
    rows: spend.value.rows,
    todayMicros: spend.value.todayMicros,
    capMicros: spend.value.capMicros,
    paused: flags.value.pauseCloud,
  });
}
