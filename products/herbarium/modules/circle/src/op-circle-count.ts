import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";

async function selected(
  ctx: ModuleContext,
  entity: string,
  where: Record<string, unknown>,
): Promise<Record<string, unknown>[]> {
  const found = await ctx.db.select(entity, where);
  if (found.status !== "ok") throw new Error(`circle.db: select ${entity} failed`);
  return found.value;
}

export async function circleCount(
  ctx: ModuleContext,
  input: In<"circle_count">,
): Promise<Result<Out<"circle_count">>> {
  void input;
  const logs = new Set<string>();
  for (const row of await selected(ctx, "circle_member", {})) {
    if (row["role"] === "member") logs.add(String(row["day_log_id"]));
  }
  return ok({ circles: logs.size });
}
