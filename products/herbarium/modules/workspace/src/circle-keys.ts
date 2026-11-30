import type { z } from "zod";
import type { ModuleContext } from "@fp/contract";
import { isErr, ok } from "@fp/kernel";
import type { PlatformError, Result } from "@fp/kernel";
import { contract as recordsContract } from "../../records/contract/index.js";
import { mapDownstream, storeUnavailable } from "./common.js";

export type DayRef = { key: string; label: { name: string; placeName?: string }; day: string };

type Traits = z.infer<
  typeof recordsContract.operations.get_record.output
>["detail"]["body"]["traits"];

export async function dayRefOf(
  ctx: ModuleContext,
  dayLogId: string,
): Promise<Result<DayRef | null>> {
  const records = ctx.client(recordsContract);
  let cursor: string | undefined;
  for (;;) {
    const listed = await records.list_day_logs(
      cursor === undefined ? { limit: 100 } : { cursor, limit: 100 },
    );
    if (isErr(listed)) return mapDownstream(listed);
    const item = listed.value.items.find((entry) => entry.id === dayLogId);
    if (item !== undefined) {
      const key = listed.value.keys?.find((entry) => entry.dayLogId === dayLogId)?.key;
      if (key === undefined) return ok(null);
      return ok({ key, label: item.label, day: item.when.day });
    }
    if (listed.value.nextCursor === "") return ok(null);
    cursor = listed.value.nextCursor;
  }
}

export async function recordKeyOf(
  ctx: ModuleContext,
  specimenId: string,
): Promise<Result<{ key: string; traits: Traits | null }>> {
  const record = await ctx.client(recordsContract).get_record({ specimenId });
  if (isErr(record)) {
    if (record.error.class === "not_found") return ok({ key: specimenId, traits: null });
    return mapDownstream(record);
  }
  const key = record.value.keys?.record ?? specimenId;
  return ok({ key, traits: record.value.detail.body.traits });
}

export function circleFailure(result: {
  status: "error";
  error: PlatformError;
}): Result<never> {
  if (result.error.code === "circle.store_unavailable") return storeUnavailable(result.error);
  return mapDownstream(result);
}
