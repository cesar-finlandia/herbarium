import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as recordsContract } from "../../records/contract/index.js";
import { mapDownstream } from "./common.js";
import type { In, Out } from "./types.js";

export async function manageRecords(
  ctx: ModuleContext,
  input: In<"manage_records">,
): Promise<Result<Out<"manage_records">>> {
  const records = ctx.client(recordsContract);
  const list = await records.list_records({
    ...(input.dayLogId === undefined ? {} : { dayLogId: input.dayLogId }),
    ...(input.state === undefined ? {} : { state: input.state }),
    limit: 50,
  });
  if (isErr(list)) return mapDownstream(list);
  const counts = await records.record_counts({
    ...(input.dayLogId === undefined ? {} : { dayLogId: input.dayLogId }),
  });
  if (isErr(counts)) return mapDownstream(counts);
  return ok({
    rows: list.value.items,
    records: counts.value.records,
    species: counts.value.species,
    tiesResolved: counts.value.tiesResolved,
  });
}
