import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as recordsContract } from "../../records/contract/index.js";
import { mapDownstream, refuse } from "./common.js";
import type { In, Out } from "./types.js";

export async function startDayLog(
  ctx: ModuleContext,
  input: In<"start_day_log">,
): Promise<Result<Out<"start_day_log">>> {
  if (input.name.trim() === "") return refuse("name");
  const logged = await ctx.client(recordsContract).create_day_log({
    opId: input.opId,
    name: input.name,
    placeName: input.placeName,
    day: input.day,
  });
  if (isErr(logged)) return mapDownstream(logged);
  return ok({ dayLog: logged.value.dayLog });
}
