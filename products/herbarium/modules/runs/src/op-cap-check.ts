import type { ModuleContext } from "@fp/contract";
import { ok } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import { today } from "./common.js";
import type { In, Out } from "./types.js";

export async function capCheck(
  ctx: ModuleContext,
  input: In<"cap_check">,
): Promise<Result<Out<"cap_check">>> {
  const configured = input.dailyCap ?? ctx.config["cap_fallback"];
  const whole = typeof configured === "number" && Number.isInteger(configured);
  const cap = whole && (configured as number) >= 0 ? (configured as number) : 20;
  if (input.lane === "on_device") return ok({ remaining: cap, allowed: true });
  const found = await ctx.db.select("cap_counter", { day: today(), lane: "in_cloud" });
  if (found.status !== "ok") throw new Error("runs.db: select cap_counter failed");
  const used = found.value[0] === undefined ? 0 : Number(found.value[0]["calls"]);
  const remaining = Math.max(0, cap - used);
  return ok({ remaining, allowed: remaining > 0 });
}
