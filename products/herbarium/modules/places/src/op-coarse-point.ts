import type { ModuleContext } from "@fp/contract";
import { ok } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import { missing } from "./common.js";
import type { In, Out } from "./types.js";

export async function coarsePoint(
  ctx: ModuleContext,
  input: In<"coarse_point">,
): Promise<Result<Out<"coarse_point">>> {
  const found = await ctx.db.select("pin", { specimen_id: input.specimenId });
  if (found.status !== "ok") throw new Error("places.db: select pin failed");
  const row = found.value[0];
  if (row === undefined) return missing("pin");
  return ok({ cell: String(row["cell"]), coarse: Boolean(row["coarse"]) });
}
