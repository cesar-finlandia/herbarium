import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as runsContract } from "../../runs/contract/index.js";
import { mapDownstream } from "./common.js";
import type { In, Out } from "./types.js";

const NEWEST_RUNS = 10;

export async function compareLanes(
  ctx: ModuleContext,
  input: In<"compare_lanes">,
): Promise<Result<Out<"compare_lanes">>> {
  const runs = ctx.client(runsContract);
  const compared = await runs.lane_compare(input.days === undefined ? {} : { days: input.days });
  if (isErr(compared)) return mapDownstream(compared);
  const listed = await runs.list_runs({ limit: NEWEST_RUNS });
  if (isErr(listed)) return mapDownstream(listed);
  return ok({ ...compared.value, runs: listed.value.items });
}
