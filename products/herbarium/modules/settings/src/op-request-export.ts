import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { nowIso } from "./common.js";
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

export async function requestExport(
  ctx: ModuleContext,
  input: In<"request_export">,
): Promise<Result<Out<"request_export">>> {
  const key = `export:${input.opId}`;
  const prior = (await selected(ctx, "setting", { key }))[0];
  if (prior !== undefined) return ok({ requestId: String(prior["id"]) });
  const requestId = await inserted(ctx, "setting", { key, value: nowIso() });
  return ok({ requestId });
}
