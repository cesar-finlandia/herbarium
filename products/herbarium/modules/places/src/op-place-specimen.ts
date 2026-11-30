import type { ModuleContext } from "@fp/contract";
import { ok } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import { refuse } from "./common.js";
import {
  cellForKept,
  cellForPoint,
  pinRow,
  refusalForPoint,
  storePinRow,
} from "./op-place-specimen-steps.js";
import type { In, Out } from "./types.js";

export async function placeSpecimen(
  ctx: ModuleContext,
  input: In<"place_specimen">,
): Promise<Result<Out<"place_specimen">>> {
  const seen = await ctx.db.select("pin", { op_id: input.opId });
  if (seen.status !== "ok") throw new Error("places.db: select pin failed");
  const replay = seen.value[0];
  if (replay !== undefined) {
    return ok({ cell: String(replay["cell"]), coarse: Boolean(replay["coarse"]) });
  }
  const refusal = refusalForPoint(input.latE5, input.lonE5);
  if (refusal !== null) return refuse(refusal);
  const found = await ctx.db.select("pin", { specimen_id: input.specimenId });
  if (found.status !== "ok") throw new Error("places.db: select pin failed");
  const pin = found.value[0];
  const hasPoint = input.latE5 !== undefined;
  if (!hasPoint && pin === undefined) return refuse("no point and no pin");
  const placed = hasPoint
    ? cellForPoint(input.latE5 as number, input.lonE5 as number, input.sensitive, ctx.config)
    : cellForKept(pin as Record<string, unknown>, input.sensitive, ctx.config);
  const row = pinRow(input, pin, placed.cell, placed.coarse);
  await storePinRow(ctx, pin, row);
  return ok({ cell: placed.cell, coarse: placed.coarse });
}
