import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { getSetting, putSetting, readView } from "../src/settings-store.js";
import { moduleContext } from "./support/context.js";

function withConfig(ctx: ModuleContext, config: Record<string, unknown>): ModuleContext {
  return { ...ctx, config } as unknown as ModuleContext;
}

async function rows(ctx: ModuleContext, entity: string, where: Record<string, unknown>): Promise<Record<string, unknown>[]> {
  const found = await ctx.db.select(entity, where);
  if (found.status !== "ok") throw new Error("expected a select");
  return found.value;
}

describe("settings store", () => {
  it("a missing setting is null and a stored one is returned", async () => {
    const ctx = moduleContext("settings");
    expect(await getSetting(ctx, "default_lane")).toBeNull();
    await putSetting(ctx, "default_lane", "only_in_cloud");
    expect(await getSetting(ctx, "default_lane")).toEqual("only_in_cloud");
  });

  it("putSetting updates an existing key without a second row", async () => {
    const ctx = moduleContext("settings");
    await putSetting(ctx, "default_lane", "only_in_cloud");
    await putSetting(ctx, "default_lane", "prefer_on_device");
    expect(await rows(ctx, "setting", { key: "default_lane" })).toHaveLength(1);
    expect(await getSetting(ctx, "default_lane")).toEqual("prefer_on_device");
  });

  it("readView uses the configured defaults", async () => {
    const ctx = withConfig(moduleContext("settings"), {
      default_lane: "only_in_cloud",
      forest_mode_default: true,
      daily_cloud_cap: 7,
      retention_days: 90,
    });
    expect(await readView(ctx)).toEqual({
      lanes: { defaultLane: "only_in_cloud", forestMode: true },
      limits: { dailyCloudCap: 7, retentionDays: 90 },
      sensitiveDefault: false,
    });
  });

  it("readView prefers stored values", async () => {
    const ctx = moduleContext("settings");
    await putSetting(ctx, "default_lane", "only_in_cloud");
    await putSetting(ctx, "forest_mode", "true");
    await putSetting(ctx, "sensitive_default", "true");
    await ctx.db.insert("cap_policy", { daily_cloud_cap: 5, rate_limit_per_minute: 10, op_id: "op-1" });
    await ctx.db.insert("retention_policy", { retention_days: 60, op_id: "op-1" });
    expect(await readView(ctx)).toEqual({
      lanes: { defaultLane: "only_in_cloud", forestMode: true },
      limits: { dailyCloudCap: 5, retentionDays: 60 },
      sensitiveDefault: true,
    });
  });

  it("an invalid configured cap falls back to 20", async () => {
    const ctx = withConfig(moduleContext("settings"), { daily_cloud_cap: "many" });
    expect((await readView(ctx)).limits.dailyCloudCap).toEqual(20);
  });
});
