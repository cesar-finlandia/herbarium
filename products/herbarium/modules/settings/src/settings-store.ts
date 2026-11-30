import type { z } from "zod";
import type { ModuleContext } from "@fp/contract";
import { Mode, SettingsView } from "../../vocab/contract/index.js";
import { nowIso } from "./common.js";

async function selected(
  ctx: ModuleContext,
  entity: string,
  where: Record<string, unknown>,
): Promise<Record<string, unknown>[]> {
  const found = await ctx.db.select(entity, where);
  if (found.status !== "ok") throw new Error(`settings.db: select ${entity} failed`);
  return found.value;
}

function whole(raw: unknown, min: number, max: number, fallback: number): number {
  if (typeof raw !== "number" || !Number.isInteger(raw)) return fallback;
  if (raw < min || raw > max) return fallback;
  return raw;
}

function laneOf(raw: unknown): z.infer<typeof Mode> {
  const parsed = Mode.safeParse(raw);
  return parsed.success ? parsed.data : "prefer_on_device";
}

export async function getSetting(ctx: ModuleContext, key: string): Promise<string | null> {
  const row = (await selected(ctx, "setting", { key }))[0];
  return row === undefined ? null : String(row["value"]);
}

export async function putSetting(ctx: ModuleContext, key: string, value: string): Promise<void> {
  const row = (await selected(ctx, "setting", { key }))[0];
  if (row === undefined) {
    const made = await ctx.db.insert("setting", { key, value });
    if (made.status !== "ok") throw new Error("settings.db: insert setting failed");
    return;
  }
  const done = await ctx.db.update("setting", { key }, { value });
  if (done.status !== "ok") throw new Error("settings.db: update setting failed");
}

export async function readView(ctx: ModuleContext): Promise<z.infer<typeof SettingsView>> {
  const laneStored = await getSetting(ctx, "default_lane");
  const defaultLane = laneOf(laneStored ?? ctx.config["default_lane"]);
  const forestStored = await getSetting(ctx, "forest_mode");
  const forestRaw = forestStored ?? ctx.config["forest_mode_default"];
  const forestMode = typeof forestRaw === "boolean" ? forestRaw : forestRaw === "true";
  const caps = await selected(ctx, "cap_policy", {});
  const capRow = caps[caps.length - 1];
  const fallbackCap = whole(ctx.config["daily_cloud_cap"], 0, 100, 20);
  const cap = capRow === undefined ? fallbackCap : Number(capRow["daily_cloud_cap"]);
  const kept = await selected(ctx, "retention_policy", {});
  const keepRow = kept[kept.length - 1];
  const fallbackDays = whole(ctx.config["retention_days"], 30, 3650, 365);
  const days = keepRow === undefined ? fallbackDays : Number(keepRow["retention_days"]);
  const sensitiveDefault = (await getSetting(ctx, "sensitive_default")) === "true";
  const created = await getSetting(ctx, "created_at");
  if (created === null) await putSetting(ctx, "created_at", nowIso());
  return {
    lanes: { defaultLane, forestMode },
    limits: { dailyCloudCap: cap, retentionDays: days },
    sensitiveDefault,
  };
}
