import type { ModuleContext } from "@fp/contract";
import { ok } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";
import { clash, nowIso, refuse } from "./common.js";

async function selected(
  ctx: ModuleContext,
  entity: string,
  where: Record<string, unknown>,
): Promise<Record<string, unknown>[]> {
  const found = await ctx.db.select(entity, where);
  if (found.status !== "ok") throw new Error(`runs.db: select ${entity} failed`);
  return found.value;
}

async function inserted(
  ctx: ModuleContext,
  entity: string,
  row: Record<string, unknown>,
): Promise<string> {
  const made = await ctx.db.insert(entity, row);
  if (made.status !== "ok") throw new Error(`runs.db: insert ${entity} failed`);
  return made.value.id;
}

function budgetOf(ctx: ModuleContext): number {
  const raw = ctx.config["call_budget_per_run"];
  const whole = typeof raw === "number" && Number.isInteger(raw);
  if (whole && (raw as number) >= 1 && (raw as number) <= 200) return raw as number;
  return 30;
}

export async function startRun(
  ctx: ModuleContext,
  input: In<"start_run">,
): Promise<Result<Out<"start_run">>> {
  const replay = (await selected(ctx, "agent_run", { op_id: input.opId }))[0];
  if (replay !== undefined) {
    return ok({
      runId: String(replay["id"]),
      budgetCalls: Number(replay["budget_calls"]),
    });
  }
  if (input.specimenIds.length === 0) return refuse("specimens");
  const open = await selected(ctx, "agent_run", { finished: false });
  const wanted = new Set(input.specimenIds);
  const busy = open.some((row) => {
    const raw = row["specimen_ids_json"];
    const ids: unknown = typeof raw === "string" ? JSON.parse(raw) : raw;
    return Array.isArray(ids) && ids.some((id) => wanted.has(String(id)));
  });
  if (busy) return clash("a run is open for a specimen");
  const budget = budgetOf(ctx);
  const runId = await inserted(ctx, "agent_run", {
    specimen_ids_json: JSON.stringify(input.specimenIds),
    mode: input.mode,
    started_at: nowIso(),
    outcome: "",
    finished: false,
    calls: 0,
    cost_micros: 0,
    budget_calls: budget,
    first_lane: "",
    op_id: input.opId,
  });
  return ok({ runId, budgetCalls: budget });
}
