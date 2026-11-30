import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";

export async function recordCounts(
  ctx: ModuleContext,
  input: In<"record_counts">,
): Promise<Result<Out<"record_counts">>> {
  const where = input.dayLogId === undefined ? {} : { day_log_id: input.dayLogId };
  const found = await ctx.db.select("specimen", where);
  if (found.status !== "ok") throw new Error("records.db: select failed");
  const names = new Set<string>();
  let ties = 0;
  for (const row of found.value) {
    if (row["tie_resolved"] === true) ties += 1;
    if (row["state"] !== "confirmed" || String(row["rank"]) !== "species") continue;
    if (String(row["name"]) !== "") names.add(String(row["name"]));
  }
  return ok({ records: found.value.length, species: names.size, tiesResolved: ties });
}
