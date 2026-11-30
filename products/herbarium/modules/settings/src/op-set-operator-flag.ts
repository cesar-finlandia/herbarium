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

async function inserted(
  ctx: ModuleContext,
  entity: string,
  row: Record<string, unknown>,
): Promise<string> {
  const made = await ctx.db.insert(entity, row);
  if (made.status !== "ok") throw new Error(`settings.db: insert ${entity} failed`);
  return made.value.id;
}

export async function setOperatorFlag(
  ctx: ModuleContext,
  input: In<"set_operator_flag">,
): Promise<Result<Out<"set_operator_flag">>> {
  const replay = (await selected(ctx, "operator_flag", { op_id: input.opId }))[0];
  if (replay !== undefined) {
    return ok({ flag: String(replay["flag"]), value: replay["value"] === true });
  }
  const prior = (await selected(ctx, "operator_flag", { flag: input.flag }))[0];
  if (prior === undefined) {
    const row = { flag: input.flag, value: input.value, op_id: input.opId };
    await inserted(ctx, "operator_flag", row);
  } else {
    const patch = { value: input.value, op_id: input.opId };
    const done = await ctx.db.update("operator_flag", { flag: input.flag }, patch);
    if (done.status !== "ok") throw new Error("settings.db: update operator_flag failed");
  }
  return ok({ flag: input.flag, value: input.value });
}
