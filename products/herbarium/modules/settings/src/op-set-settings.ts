import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { refuse } from "./common.js";
import { getSetting, putSetting, readView } from "./settings-store.js";
import type { In, Out } from "./types.js";

async function inserted(
  ctx: ModuleContext,
  entity: string,
  row: Record<string, unknown>,
): Promise<string> {
  const made = await ctx.db.insert(entity, row);
  if (made.status !== "ok") throw new Error(`settings.db: insert ${entity} failed`);
  return made.value.id;
}

function rejectedFor(days: number | undefined, name: string | undefined): string | null {
  if (days !== undefined && (days < 30 || days > 3650)) return "retentionDays";
  if (name !== undefined && (name === "" || name.length > 200)) return "displayName";
  return null;
}

async function storeFields(
  ctx: ModuleContext,
  input: In<"set_settings">,
  name: string | undefined,
): Promise<void> {
  if (input.defaultLane !== undefined) await putSetting(ctx, "default_lane", input.defaultLane);
  if (input.forestMode !== undefined) {
    await putSetting(ctx, "forest_mode", String(input.forestMode));
  }
  if (input.sensitiveDefault !== undefined) {
    await putSetting(ctx, "sensitive_default", String(input.sensitiveDefault));
  }
  if (name !== undefined) await putSetting(ctx, "display_name", name);
  if (input.retentionDays !== undefined) {
    const row = { retention_days: input.retentionDays, op_id: input.opId };
    await inserted(ctx, "retention_policy", row);
  }
}

export async function setSettings(
  ctx: ModuleContext,
  input: In<"set_settings">,
): Promise<Result<Out<"set_settings">>> {
  const lastOp = await getSetting(ctx, "last_op");
  if (lastOp === input.opId) return ok({ settings: await readView(ctx) });
  const name = input.displayName === undefined ? undefined : input.displayName.trim();
  const detail = rejectedFor(input.retentionDays, name);
  if (detail !== null) return refuse(detail);
  await storeFields(ctx, input, name);
  await putSetting(ctx, "last_op", input.opId);
  return ok({ settings: await readView(ctx) });
}
