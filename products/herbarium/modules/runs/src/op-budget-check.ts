import type { ModuleContext } from "@fp/contract";
import { ok } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import { missing } from "./common.js";
import type { In, Out } from "./types.js";

export async function budgetCheck(
  ctx: ModuleContext,
  input: In<"budget_check">,
): Promise<Result<Out<"budget_check">>> {
  const found = await ctx.db.select("agent_run", { id: input.runId });
  if (found.status !== "ok") throw new Error("runs.db: select agent_run failed");
  const run = found.value[0];
  if (run === undefined) return missing("run");
  const callsLeft = Math.max(0, Number(run["budget_calls"]) - Number(run["calls"]));
  return ok({ callsLeft, allowed: callsLeft > 0 && run["finished"] !== true });
}
