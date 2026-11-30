import { describe, expect, it } from "vitest";
import { getSettings } from "../src/op-get-settings.js";
import { putSetting } from "../src/settings-store.js";
import { moduleContext } from "./support/context.js";

describe("getSettings", () => {
  it("an account with no rows gets the configured defaults", async () => {
    const result = await getSettings(moduleContext("settings"), {});
    if (result.status !== "ok") throw new Error("expected settings");
    expect(result.value).toEqual({
      settings: {
        lanes: { defaultLane: "prefer_on_device", forestMode: false },
        limits: { dailyCloudCap: 20, retentionDays: 365 },
        sensitiveDefault: false,
      },
    });
  });

  it("stored settings replace the defaults", async () => {
    const ctx = moduleContext("settings");
    await putSetting(ctx, "default_lane", "only_in_cloud");
    const result = await getSettings(ctx, {});
    if (result.status !== "ok") throw new Error("expected settings");
    expect(result.value.settings.lanes.defaultLane).toEqual("only_in_cloud");
  });

  it("the first call stores created_at once", async () => {
    const ctx = moduleContext("settings");
    await getSettings(ctx, {});
    await getSettings(ctx, {});
    const found = await ctx.db.select("setting", { key: "created_at" });
    if (found.status !== "ok") throw new Error("expected a select");
    expect(found.value).toHaveLength(1);
  });
});
