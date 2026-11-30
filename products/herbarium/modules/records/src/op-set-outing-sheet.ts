import { isErr, ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { missing } from "./common.js";
import type { In, Out } from "./types.js";

function cleanTargets(targets: string[]): string[] {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const raw of targets.slice(0, 50)) {
    const target = raw.trim();
    const key = target.toLowerCase();
    if (target === "" || seen.has(key)) continue;
    seen.add(key);
    kept.push(target);
  }
  return kept;
}

export async function setOutingSheet(
  ctx: ModuleContext,
  input: In<"set_outing_sheet">,
): Promise<Result<Out<"set_outing_sheet">>> {
  const found = await ctx.db.select("day_log", { id: input.dayLogId });
  if (found.status !== "ok") throw new Error("records.db: select failed");
  if (found.value[0] === undefined) return missing("day_log");
  const targets = cleanTargets(input.targets);
  const removed = await ctx.db.delete("outing_target", { day_log_id: input.dayLogId });
  if (removed.status !== "ok") throw new Error("records.db: delete failed");
  for (const target of targets) {
    const made = await ctx.db.insert("outing_target", { day_log_id: input.dayLogId, target });
    if (isErr(made)) throw new Error("records.db: insert failed");
  }
  return ok({ targets: targets.length });
}
