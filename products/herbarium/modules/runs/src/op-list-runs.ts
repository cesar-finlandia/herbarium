import type { ModuleContext } from "@fp/contract";
import { ok } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import { pageOf, pageWindow } from "./common.js";
import { runHead } from "./head.js";
import type { In, Out } from "./types.js";

function startedFirst(
  a: Record<string, unknown>,
  b: Record<string, unknown>,
): number {
  if (String(a["started_at"]) !== String(b["started_at"])) {
    return String(a["started_at"]) > String(b["started_at"]) ? -1 : 1;
  }
  if (String(a["id"]) === String(b["id"])) return 0;
  return String(a["id"]) < String(b["id"]) ? -1 : 1;
}

export async function listRuns(
  ctx: ModuleContext,
  input: In<"list_runs">,
): Promise<Result<Out<"list_runs">>> {
  const window = pageWindow(input);
  const found = await ctx.db.select("agent_run", {});
  if (found.status !== "ok") throw new Error("runs.db: select agent_run failed");
  const heads = [...found.value].sort(startedFirst).map((row) => runHead(row));
  return ok(pageOf(heads.slice(window.offset, window.offset + window.limit + 1), window));
}
