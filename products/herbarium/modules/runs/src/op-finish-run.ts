import type { ModuleContext } from "@fp/contract";
import { ok } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import { missing, refuse } from "./common.js";
import { runHead } from "./head.js";
import type { In, Out } from "./types.js";

export async function finishRun(
  ctx: ModuleContext,
  input: In<"finish_run">,
): Promise<Result<Out<"finish_run">>> {
  const found = await ctx.db.select("agent_run", { id: input.runId });
  if (found.status !== "ok") throw new Error("runs.db: select agent_run failed");
  const row = found.value[0];
  if (row === undefined) return missing("run");
  if (input.outcome.trim() === "") return refuse("outcome");
  if (row["finished"] === true) {
    if (String(row["outcome"]) === input.outcome) return ok({ run: runHead(row) });
    return refuse("run already finished");
  }
  const saved = await ctx.db.update(
    "agent_run",
    { id: input.runId },
    { finished: true, outcome: input.outcome },
  );
  if (saved.status !== "ok") throw new Error("runs.db: update agent_run failed");
  return ok({ run: runHead({ ...row, finished: true, outcome: input.outcome }) });
}
