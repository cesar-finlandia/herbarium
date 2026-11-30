import { describe, expect, it } from "vitest";
import { setSettings } from "../src/op-set-settings.js";
import { getSetting } from "../src/settings-store.js";
import { moduleContext } from "./support/context.js";

describe("setSettings", () => {
  it("each field is stored and read back", async () => {
    const ctx = moduleContext("settings");
    const result = await setSettings(ctx, {
      opId: "op-1",
      defaultLane: "only_in_cloud",
      forestMode: true,
      retentionDays: 60,
      sensitiveDefault: true,
      displayName: "  Ada  ",
    });
    if (result.status !== "ok") throw new Error("expected settings");
    expect(result.value).toEqual({
      settings: {
        lanes: { defaultLane: "only_in_cloud", forestMode: true },
        limits: { dailyCloudCap: 20, retentionDays: 60 },
        sensitiveDefault: true,
      },
    });
    expect(await getSetting(ctx, "display_name")).toEqual("Ada");
  });

  it("a retention of 29 days is refused", async () => {
    const result = await setSettings(moduleContext("settings"), { opId: "op-1", retentionDays: 29 });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("settings.rejected");
  });

  it("an empty display name is refused", async () => {
    const result = await setSettings(moduleContext("settings"), { opId: "op-1", displayName: "   " });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("settings.rejected");
  });

  it("the same operation id changes nothing", async () => {
    const ctx = moduleContext("settings");
    const first = await setSettings(ctx, { opId: "op-1", retentionDays: 60 });
    const second = await setSettings(ctx, { opId: "op-1", retentionDays: 90 });
    if (first.status !== "ok" || second.status !== "ok") throw new Error("expected settings");
    expect(second.value).toEqual(first.value);
    const kept = await ctx.db.select("retention_policy", {});
    if (kept.status !== "ok") throw new Error("expected a select");
    expect(kept.value).toHaveLength(1);
  });

  it("a call with no field returns the current view", async () => {
    const ctx = moduleContext("settings");
    await setSettings(ctx, { opId: "op-1", defaultLane: "only_in_cloud" });
    const result = await setSettings(ctx, { opId: "op-2" });
    if (result.status !== "ok") throw new Error("expected settings");
    expect(result.value.settings.lanes.defaultLane).toEqual("only_in_cloud");
  });
});
