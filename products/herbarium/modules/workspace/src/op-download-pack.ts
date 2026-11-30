import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { contract as placesContract } from "../../places/contract/index.js";
import { mapDownstream } from "./common.js";
import type { In, Out } from "./types.js";

export async function downloadPack(
  ctx: ModuleContext,
  input: In<"download_pack">,
): Promise<Result<Out<"download_pack">>> {
  const plan = await ctx.client(keysContract).pack_download_plan({ packId: input.packId });
  if (isErr(plan)) return mapDownstream(plan);
  let tiles = 0;
  let areaBytes = 0;
  if (input.dayLogId !== undefined) {
    const area = await ctx.client(placesContract).area_pack_plan({ dayLogId: input.dayLogId });
    if (isErr(area)) {
      if (area.error.code !== "places.not_found") return mapDownstream(area);
    } else {
      tiles = area.value.tiles;
      areaBytes = area.value.bytes;
    }
  }
  return ok({ files: plan.value.files, bytes: plan.value.bytes + areaBytes, tiles });
}
