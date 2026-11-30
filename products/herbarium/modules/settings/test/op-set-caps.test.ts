import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { setCaps } from "../src/op-set-caps.js";
import { moduleContext } from "./support/context.js";

function withConfig(ctx: ModuleContext, config: Record<string, unknown>): ModuleContext {
  return { ...ctx, config } as unknown as ModuleContext;
}

describe("setCaps", () => {
  it("a cap inside the limit is stored", async () => {
    const result = await setCaps(moduleContext("settings"), { opId: "op-1", dailyCloudCap: 7 });
    if (result.status !== "ok") throw new Error("expected settings");
    expect(result.value.settings.limits.dailyCloudCap).toEqual(7);
  });

  it("a cap above the limit is refused", async () => {
    const ctx = withConfig(moduleContext("settings"), { operator_cap_max: 5 });
    const result = await setCaps(ctx, { opId: "op-1", dailyCloudCap: 7 });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("settings.rejected");
    const kept = await ctx.db.select("cap_policy", {});
    if (kept.status !== "ok") throw new Error("expected a select");
    expect(kept.value).toHaveLength(0);
  });

  it("a cap of 0 turns the cloud off", async () => {
    const result = await setCaps(moduleContext("settings"), { opId: "op-1", dailyCloudCap: 0 });
    if (result.status !== "ok") throw new Error("expected settings");
    expect(result.value.settings.limits.dailyCloudCap).toEqual(0);
  });

  it("the same operation id stores one row", async () => {
    const ctx = moduleContext("settings");
    await setCaps(ctx, { opId: "op-1", dailyCloudCap: 7 });
    await setCaps(ctx, { opId: "op-1", dailyCloudCap: 9 });
    const kept = await ctx.db.select("cap_policy", {});
    if (kept.status !== "ok") throw new Error("expected a select");
    expect(kept.value).toHaveLength(1);
  });
});
