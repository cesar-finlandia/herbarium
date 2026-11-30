import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr } from "@fp/kernel";
import { contract as recordsContract } from "../../records/contract/index.js";
import { mapDownstream, refuse } from "./common.js";
import { finishCapture, storePhotos, storePoint } from "./op-capture-specimen-steps.js";
import type { In, Out } from "./types.js";

export async function captureSpecimen(
  ctx: ModuleContext,
  input: In<"capture_specimen">,
): Promise<Result<Out<"capture_specimen">>> {
  if (input.photos.length === 0) return refuse("photos");
  const records = ctx.client(recordsContract);
  const added = await records.add_specimen({
    opId: `${input.opId}:s`,
    dayLogId: input.dayLogId,
    sensitive: input.sensitive,
  });
  if (isErr(added)) return mapDownstream(added);
  const stored = await storePhotos(ctx, added.value.specimen.id, input);
  if (isErr(stored)) return stored;
  if (input.latE5 !== undefined && input.lonE5 !== undefined) {
    const point = {
      opId: input.opId,
      specimenId: added.value.specimen.id,
      sensitive: input.sensitive,
      latE5: input.latE5,
      lonE5: input.lonE5,
      dayLogId: input.dayLogId,
    };
    const pointed = await storePoint(ctx, point);
    if (isErr(pointed)) return pointed;
  }
  const pointed =
    input.latE5 !== undefined && input.lonE5 !== undefined;
  return finishCapture(ctx, {
    opId: input.opId,
    specimenId: added.value.specimen.id,
    sensitive: input.sensitive,
    pointed,
  });
}
