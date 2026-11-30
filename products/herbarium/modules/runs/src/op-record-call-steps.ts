import type { AiCallResult, ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { clash, nowIso, refuse, today } from "./common.js";
import type { In, Out } from "./types.js";

export function replayCall(row: Record<string, unknown>): Out<"record_call"> {
  return {
    text: String(row["output_text"]),
    provenance: {
      via: {
        lane: row["lane"] as "on_device" | "in_cloud",
        model: String(row["model"]),
      },
      cost: {
        costMicros: Number(row["cost_micros"]),
        callId: String(row["id"]),
      },
      at: String(row["at"]),
    },
  };
}

export function guardRun(
  run: Record<string, unknown>,
  input: In<"record_call">,
): Result<never> | null {
  if (run["finished"] === true) return clash("run is finished");
  if (Number(run["calls"]) >= Number(run["budget_calls"])) {
    return clash("run stopped at its budget");
  }
  if (run["mode"] === "only_on_device" && input.lane === "in_cloud") {
    return refuse("lane is not allowed by the mode");
  }
  if (run["mode"] === "only_in_cloud" && input.lane === "on_device") {
    return refuse("lane is not allowed by the mode");
  }
  const sensitive = input.sensitive ?? false;
  if (sensitive && input.lane === "in_cloud") {
    return refuse("a sensitive specimen never uses the cloud");
  }
  return null;
}

export function guardCapRow(
  counter: Record<string, unknown> | undefined,
  cap: number,
): Result<never> | null {
  if (counter !== undefined && Number(counter["calls"]) >= cap) {
    return clash("daily cloud cap reached");
  }
  return null;
}

export async function insertCall(
  ctx: ModuleContext,
  run: Record<string, unknown>,
  input: In<"record_call">,
  answered: AiCallResult,
): Promise<{ callId: string; text: string; at: string }> {
  const text = answered.text.slice(0, 2000);
  const at = nowIso();
  const made = await ctx.db.insert("trace_event", {
    run_id: input.runId,
    seq: Number(run["calls"]) + 1,
    role: input.role,
    lane: input.lane,
    model: answered.model,
    cost_micros: answered.costMicros,
    tokens_in: answered.tokensIn,
    tokens_out: answered.tokensOut,
    sensitive: input.sensitive === true,
    output_text: text,
    at,
    op_id: input.opId,
  });
  if (made.status !== "ok") throw new Error("runs.db: insert trace_event failed");
  return { callId: made.value.id, text, at };
}

export async function tallyRun(
  ctx: ModuleContext,
  run: Record<string, unknown>,
  lane: "on_device" | "in_cloud",
  cost: number,
): Promise<void> {
  const patch: Record<string, unknown> = {
    calls: Number(run["calls"]) + 1,
    cost_micros: Number(run["cost_micros"]) + cost,
  };
  if (run["first_lane"] === "") patch["first_lane"] = lane;
  await ctx.db.update("agent_run", { id: String(run["id"]) }, patch);
}

export async function tallyCall(
  ctx: ModuleContext,
  lane: "on_device" | "in_cloud",
  cost: number,
  opId: string,
): Promise<void> {
  const day = today();
  const ledgers = await ctx.db.select("cost_ledger", { day, lane });
  if (ledgers.status !== "ok") throw new Error("runs.db: select cost_ledger failed");
  const ledger = ledgers.value[0];
  if (ledger === undefined) {
    await ctx.db.insert("cost_ledger", { day, lane, calls: 1, cost_micros: cost, op_id: opId });
  } else {
    await ctx.db.update(
      "cost_ledger",
      { id: String(ledger["id"]) },
      { calls: Number(ledger["calls"]) + 1, cost_micros: Number(ledger["cost_micros"]) + cost },
    );
  }
  const counters = await ctx.db.select("cap_counter", { day, lane });
  if (counters.status !== "ok") throw new Error("runs.db: select cap_counter failed");
  const counter = counters.value[0];
  if (counter === undefined) {
    await ctx.db.insert("cap_counter", { day, lane, calls: 1, op_id: opId });
  } else {
    await ctx.db.update(
      "cap_counter",
      { id: String(counter["id"]) },
      { calls: Number(counter["calls"]) + 1 },
    );
  }
}
