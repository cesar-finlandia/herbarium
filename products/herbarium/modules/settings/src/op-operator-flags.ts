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
  if (found.status !== "ok") throw new Error(`settings.db: select ${entity} failed`);
  return found.value;
}

export async function operatorFlags(
  ctx: ModuleContext,
  input: In<"operator_flags">,
): Promise<Result<Out<"operator_flags">>> {
  void input;
  const flags = await selected(ctx, "operator_flag", {});
  const pause = flags.find((row) => row["flag"] === "pause_cloud");
  const banner = flags.find((row) => row["flag"] === "degraded_banner");
  return ok({ pauseCloud: pause?.["value"] === true, degradedBanner: banner?.["value"] === true });
}
