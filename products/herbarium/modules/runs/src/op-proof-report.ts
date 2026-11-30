import type { ModuleContext } from "@fp/contract";
import { ok } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";

function specimensOf(row: Record<string, unknown>): string[] {
  const raw = row["specimen_ids_json"];
  const ids: unknown = typeof raw === "string" ? JSON.parse(raw) : raw;
  return Array.isArray(ids) ? ids.map((id) => String(id)) : [];
}

function settled(outcome: unknown): string {
  return String(outcome).trim().toLowerCase();
}

export async function proofReport(
  ctx: ModuleContext,
  input: In<"proof_report">,
): Promise<Result<Out<"proof_report">>> {
  const runs = await ctx.db.select("agent_run", { finished: true });
  if (runs.status !== "ok") throw new Error("runs.db: select agent_run failed");
  const wanted = new Set(input.scenarioIds);
  const scope = runs.value.filter((row) => specimensOf(row).some((id) => wanted.has(id)));
  const events = await ctx.db.select("trace_event", {});
  if (events.status !== "ok") throw new Error("runs.db: select trace_event failed");
  const ids = new Set(scope.map((row) => String(row["id"])));
  const cloud = events.value.filter(
    (event) => ids.has(String(event["run_id"])) && event["lane"] === "in_cloud",
  );
  const byScenario = new Map(input.scenarioIds.map((id) => [id, [] as string[]]));
  for (const row of scope) {
    for (const id of specimensOf(row)) {
      if (byScenario.has(id)) byScenario.get(id)?.push(settled(row["outcome"]));
    }
  }
  const contested = [...byScenario.values()].filter((outs) => outs.length >= 2);
  const agreed = contested.filter((outs) => outs.every((out) => out === outs[0])).length;
  return ok({
    rows: scope.length,
    agreement: contested.length === 0 ? 0 : Math.round((agreed / contested.length) * 100) / 100,
    cloudCalls: cloud.length,
    sensitiveInCloud: cloud.filter((event) => event["sensitive"] === true).length,
  });
}
