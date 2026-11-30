import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import * as steps from "./op-derive-milestones-steps.js";
import type { In, Out } from "./types.js";

export async function deriveMilestones(
  ctx: ModuleContext,
  input: In<"derive_milestones">,
): Promise<Result<Out<"derive_milestones">>> {
  const where = input.dayLogId === undefined ? {} : { day_log_id: input.dayLogId };
  const specFound = await ctx.db.select("specimen", where);
  if (specFound.status !== "ok") throw new Error("records.db: select failed");
  const confFound = await ctx.db.select("confirmation", {});
  if (confFound.status !== "ok") throw new Error("records.db: select failed");
  const targFound = await ctx.db.select("outing_target", where);
  if (targFound.status !== "ok") throw new Error("records.db: select failed");
  const logFound = await ctx.db.select("day_log", {});
  if (logFound.status !== "ok") throw new Error("records.db: select failed");
  const specimens = specFound.value;
  const ids = new Set(specimens.map((row) => String(row["id"])));
  const times = steps.confirmationTimes(confFound.value, ids);
  const targets = targFound.value.map((row) => String(row["target"]));
  const logs = input.dayLogId === undefined
    ? logFound.value.map((row) => String(row["id"]))
    : [input.dayLogId];
  const milestones = [
    ...steps.familyTargetsMet(targets, specimens, times),
    ...steps.tenSpeciesInDay(logs, specimens, times),
  ];
  const first = steps.firstRecord(specimens);
  if (first !== undefined) milestones.push(first);
  const tie = steps.firstTieResolved(specimens, times);
  if (tie !== undefined) milestones.push(tie);
  milestones.sort((a, b) => (a.at < b.at ? -1 : 1));
  return ok({ milestones: milestones.slice(0, 50) });
}
