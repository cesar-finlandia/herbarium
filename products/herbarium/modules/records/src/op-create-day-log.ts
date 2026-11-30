import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { dayLogHead } from "./head.js";
import type { In, Out } from "./types.js";
import { refuse } from "./common.js";

export async function createDayLog(
  ctx: ModuleContext,
  input: In<"create_day_log">,
): Promise<Result<Out<"create_day_log">>> {
  if (input.name.trim() === "") return refuse("name");
  const replayed = await ctx.db.select("day_log", { op_id: input.opId });
  if (replayed.status !== "ok") throw new Error("records.db: select day_log failed");
  const replay = replayed.value[0];
  if (replay !== undefined) return ok({ dayLog: dayLogHead(replay) });
  const made = await ctx.db.insert("day_log", {
    name: input.name,
    place_name: input.placeName ?? "",
    day: input.day,
    specimen_count: 0,
    sync_key: crypto.randomUUID(),
    op_id: input.opId,
  });
  if (made.status !== "ok") throw new Error("records.db: insert day_log failed");
  const row = {
    id: made.value.id,
    name: input.name,
    place_name: input.placeName ?? "",
    day: input.day,
    specimen_count: 0,
  };
  return ok({ dayLog: dayLogHead(row) });
}
