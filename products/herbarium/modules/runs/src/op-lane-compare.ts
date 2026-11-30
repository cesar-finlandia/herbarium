import type { ModuleContext } from "@fp/contract";
import { ok } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";

export async function laneCompare(
  ctx: ModuleContext,
  input: In<"lane_compare">,
): Promise<Result<Out<"lane_compare">>> {
  const days = input.days ?? 7;
  const found = await ctx.db.select("trace_event", {});
  if (found.status !== "ok") throw new Error("runs.db: select trace_event failed");
  const cutoff = Date.now() - days * 86400000;
  const scoped = found.value.filter((event) => Date.parse(String(event["at"])) >= cutoff);
  const device = scoped.filter((event) => event["lane"] === "on_device").length;
  const cloud = scoped.filter((event) => event["lane"] === "in_cloud").length;
  const cost = scoped.reduce((sum, event) => sum + Number(event["cost_micros"]), 0);
  return ok({
    onDeviceShare: scoped.length === 0 ? 0 : Math.round((device / scoped.length) * 100) / 100,
    cloudCalls: cloud,
    costMicros: cost,
  });
}
