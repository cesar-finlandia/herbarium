import { describe, expect, it } from "vitest";
import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import { accountProfile } from "../src/op-account-profile.js";
import { putSetting } from "../src/settings-store.js";
import { moduleContext } from "./support/context.js";

function withPrincipal(ctx: ModuleContext, principalId: string): ModuleContext {
  return { ...ctx, correlation: { ...ctx.correlation, principalId: principalId as never } } as unknown as ModuleContext;
}

function withCircles(circles: number): Record<string, { operations: Record<string, unknown> }> {
  return { circle: { operations: { circle_count: async () => ok({ circles }) } } };
}

describe("accountProfile", () => {
  it("a stored display name is returned", async () => {
    const ctx = withPrincipal(moduleContext("settings", withCircles(2)), "user-1");
    await putSetting(ctx, "display_name", "Ada");
    const result = await accountProfile(ctx, {});
    if (result.status !== "ok") throw new Error("expected a profile");
    expect(result.value.displayName).toEqual("Ada");
    expect(result.value.circleCount).toEqual(2);
  });

  it("the principal id is the fallback name", async () => {
    const ctx = withPrincipal(moduleContext("settings", withCircles(0)), "user-1");
    const result = await accountProfile(ctx, {});
    if (result.status !== "ok") throw new Error("expected a profile");
    expect(result.value.displayName).toEqual("user-1");
  });

  it("the creation time is stored once", async () => {
    const ctx = moduleContext("settings", withCircles(0));
    const first = await accountProfile(ctx, {});
    const second = await accountProfile(ctx, {});
    if (first.status !== "ok" || second.status !== "ok") throw new Error("expected profiles");
    expect(second.value.createdAt).toEqual(first.value.createdAt);
    const found = await ctx.db.select("setting", { key: "created_at" });
    if (found.status !== "ok") throw new Error("expected a select");
    expect(found.value).toHaveLength(1);
  });

  it("the circle count comes from the circle module", async () => {
    const result = await accountProfile(moduleContext("settings", withCircles(4)), {});
    if (result.status !== "ok") throw new Error("expected a profile");
    expect(result.value.circleCount).toEqual(4);
  });
});
