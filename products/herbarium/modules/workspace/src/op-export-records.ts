import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as recordsContract } from "../../records/contract/index.js";
import { mapDownstream } from "./common.js";
import type { In, Out } from "./types.js";

export async function exportRecords(
  ctx: ModuleContext,
  input: In<"export_records">,
): Promise<Result<Out<"export_records">>> {
  const records = ctx.client(recordsContract);
  if (input.format === "pack") {
    const pack = await records.export_record_pack({
      opId: input.opId,
      dayLogId: input.dayLogId,
    });
    if (isErr(pack)) return mapDownstream(pack);
    return ok({
      fileRef: pack.value.fileRef,
      bytes: pack.value.bytes,
      emptyFields: [],
    });
  }
  const darwin = await records.export_darwin_core({
    opId: input.opId,
    dayLogId: input.dayLogId,
    keepCoordinates: input.keepCoordinates,
  });
  if (isErr(darwin)) return mapDownstream(darwin);
  return ok({
    fileRef: darwin.value.fileRef,
    bytes: darwin.value.bytes,
    emptyFields: darwin.value.emptyFields,
  });
}
