import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { refuse } from "./common.js";
import { readView } from "./settings-store.js";
import type { In, Out } from "./types.js";

async function selected(
  ctx: ModuleContext,
  entity: string,
  where: Record<string, unknown>,
): Promise<Record<string, unknown>[]> {
  const found = await ctx.db.select(entity, where);
  if (found.status !== "ok") throw new Error(`settings.db: select ${entity} failed`);
  return found.value;
}

async function inserted(
  ctx: ModuleContext,
  entity: string,
  row: Record<string, unknown>,
): Promise<string> {
  const made = await ctx.db.insert(entity, row);
  if (made.status !== "ok") throw new Error(`settings.db: insert ${entity} failed`);
  return made.value.id;
}

export async function setCaps(
  ctx: ModuleContext,
  input: In<"set_caps">,
): Promise<Result<Out<"set_caps">>> {
  const replay = (await selected(ctx, "cap_policy", { op_id: input.opId }))[0];
  if (replay !== undefined) return ok({ settings: await readView(ctx) });
  const rawMax = ctx.config["operator_cap_max"];
  const max = typeof rawMax === "number" && Number.isInteger(rawMax) ? rawMax : 100;
  if (input.dailyCloudCap > max) return refuse("dailyCloudCap");
  const rawRate = ctx.config["rate_limit_per_minute"];
  const rateOk = typeof rawRate === "number" && Number.isInteger(rawRate);
  const inRange = rateOk && (rawRate as number) >= 1 && (rawRate as number) <= 60;
  const rate = inRange ? (rawRate as number) : 10;
  await inserted(ctx, "cap_policy", {
    daily_cloud_cap: input.dailyCloudCap,
    rate_limit_per_minute: rate,
    op_id: input.opId,
  });
  return ok({ settings: await readView(ctx) });
}
