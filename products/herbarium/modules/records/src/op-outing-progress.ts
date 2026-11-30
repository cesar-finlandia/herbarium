import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { missing } from "./common.js";
import type { In, Out } from "./types.js";

function confirmedNames(rows: Record<string, unknown>[]): Set<string> {
  const names = new Set<string>();
  for (const row of rows) {
    if (row["state"] !== "confirmed") continue;
    const name = String(row["name"] ?? "");
    const family = String(row["family"] ?? "");
    if (name !== "") names.add(name.toLowerCase());
    if (family !== "") names.add(family.toLowerCase());
    const genus = name.split(" ")[0] ?? "";
    if (genus !== "") names.add(genus.toLowerCase());
  }
  return names;
}

export async function outingProgress(
  ctx: ModuleContext,
  input: In<"outing_progress">,
): Promise<Result<Out<"outing_progress">>> {
  const found = await ctx.db.select("day_log", { id: input.dayLogId });
  if (found.status !== "ok") throw new Error("records.db: select failed");
  if (found.value[0] === undefined) return missing("day_log");
  const targets = await ctx.db.select("outing_target", { day_log_id: input.dayLogId });
  if (targets.status !== "ok") throw new Error("records.db: select failed");
  const specimens = await ctx.db.select("specimen", { day_log_id: input.dayLogId });
  if (specimens.status !== "ok") throw new Error("records.db: select failed");
  const names = confirmedNames(specimens.value);
  const sheet = targets.value.map((row) => String(row["target"]));
  const open = sheet.filter((target) => !names.has(target.toLowerCase()));
  return ok({ confirmed: sheet.length - open.length, total: sheet.length, open });
}
