import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as recordsContract } from "../../records/contract/index.js";
import { mapDownstream } from "./common.js";
import type { In, Out } from "./types.js";

export async function listDayLogs(
  ctx: ModuleContext,
  input: In<"list_day_logs">,
): Promise<Result<Out<"list_day_logs">>> {
  const listed = await ctx.client(recordsContract).list_day_logs({
    cursor: input.cursor,
    limit: input.limit,
  });
  if (isErr(listed)) return mapDownstream(listed);
  const keys = listed.value.keys;
  const items = listed.value.items;
  const nextCursor = listed.value.nextCursor;
  if (keys === undefined) return ok({ items, nextCursor });
  return ok({ items, nextCursor, keys });
}
