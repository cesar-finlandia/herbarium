import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as placesContract } from "../../places/contract/index.js";
import { contract as recordsContract } from "../../records/contract/index.js";
import { mapDownstream } from "./common.js";
import { queueSync } from "./queue-sync.js";
import {
  admitRankForConfirm,
  checkSpecies,
} from "./op-confirm-record-steps.js";
import type { In, Out } from "./types.js";

export async function confirmRecord(
  ctx: ModuleContext,
  input: In<"confirm_record">,
): Promise<Result<Out<"confirm_record">>> {
  const records = ctx.client(recordsContract);
  const places = ctx.client(placesContract);
  const record = await records.get_record({ specimenId: input.specimenId });
  if (isErr(record)) return mapDownstream(record);
  const traits = record.value.detail.body.traits;
  if (input.rank === "species") {
    const check = await checkSpecies(ctx, traits, input.taxonId);
    if (isErr(check)) return check;
  } else {
    const admitted = await admitRankForConfirm(ctx, traits, input.rank, input.taxonId);
    if (isErr(admitted)) return admitted;
  }
  const confirmed = await records.confirm_species({
    opId: input.opId,
    specimenId: input.specimenId,
    taxonId: input.taxonId,
    rank: input.rank,
  });
  if (isErr(confirmed)) return mapDownstream(confirmed);
  const pinned = await places.place_specimen({
    opId: `${input.opId}:pin`,
    specimenId: input.specimenId,
    sensitive: record.value.detail.head.status.flags.sensitive,
    state: "confirmed",
  });
  const noPin = "no point and no pin";
  if (isErr(pinned) && !pinned.error.operatorDetail.includes(noPin)) {
    return mapDownstream(pinned);
  }
  const queued = await queueSync(ctx, input.opId, input.specimenId);
  if (isErr(queued)) return queued;
  return ok({ specimen: confirmed.value.specimen });
}
