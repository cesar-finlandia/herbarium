import type { ModuleContext } from "@fp/contract";
import { ok } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import { refuse, today, unavailable } from "./common.js";
import {
  guardCapRow,
  guardRun,
  insertCall,
  replayCall,
  tallyCall,
  tallyRun,
} from "./op-record-call-steps.js";
import type { In, Out } from "./types.js";

async function selected(
  ctx: ModuleContext,
  entity: string,
  where: Record<string, unknown>,
): Promise<Record<string, unknown>[]> {
  const found = await ctx.db.select(entity, where);
  if (found.status !== "ok") throw new Error(`runs.db: select ${entity} failed`);
  return found.value;
}

function capOf(ctx: ModuleContext): number {
  const raw = ctx.config["cap_fallback"];
  const whole = typeof raw === "number" && Number.isInteger(raw);
  if (whole && (raw as number) >= 0) return raw as number;
  return 20;
}

export async function recordCall(
  ctx: ModuleContext,
  input: In<"record_call">,
): Promise<Result<Out<"record_call">>> {
  const replay = (await selected(ctx, "trace_event", { op_id: input.opId }))[0];
  if (replay !== undefined) return ok(replayCall(replay));
  const run = (await selected(ctx, "agent_run", { id: input.runId }))[0];
  if (run === undefined) return refuse("unknown run");
  const blocked = guardRun(run, input);
  if (blocked !== null) return blocked;
  if (input.lane === "in_cloud") {
    const counter = (await selected(ctx, "cap_counter", { day: today(), lane: "in_cloud" }))[0];
    const capped = guardCapRow(counter, capOf(ctx));
    if (capped !== null) return capped;
  }
  const ai = await ctx.ai.call({
    role: input.role + "@" + input.lane,
    instructions: input.prompt,
    untrusted: [],
    maxOutputTokens: 600,
  });
  if (ai.status === "error") {
    return unavailable(ai.error.userMessage, `${ai.error.code}: ${ai.error.operatorDetail}`);
  }
  if (ai.status !== "ok") throw new Error("runs.ai: degraded answer without a value");
  const { callId, text, at } = await insertCall(ctx, run, input, ai.value);
  await tallyRun(ctx, run, input.lane, ai.value.costMicros);
  await tallyCall(ctx, input.lane, ai.value.costMicros, input.opId);
  return ok({
    text,
    provenance: {
      via: { lane: input.lane, model: ai.value.model },
      cost: { costMicros: ai.value.costMicros, callId },
      at,
    },
  });
}
