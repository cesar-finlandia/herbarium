import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { ok } from "@fp/kernel";
import { capCheck } from "../src/op-cap-check.js";
import { today } from "../src/common.js";
import { moduleContext } from "./support/context.js";

async function seedCounter(
  ctx: ModuleContext,
  day: string,
  calls: number,
): Promise<void> {
  const made = await ctx.db.insert("cap_counter", {
    day,
    lane: "in_cloud",
    calls,
    op_id: "op-cap",
  });
  if (made.status !== "ok") throw new Error("expected a counter");
}

describe("capCheck", () => {
  it("the device lane is always allowed", async () => {
    const ctx = moduleContext("runs");
    const result = await capCheck(ctx, { lane: "on_device" });
    expect(result).toEqual(ok({ remaining: 20, allowed: true }));
  });

  it("the cloud lane counts today's calls against the cap", async () => {
    const ctx = moduleContext("runs");
    await seedCounter(ctx, today(), 7);
    expect(await capCheck(ctx, { lane: "in_cloud" })).toEqual(ok({ remaining: 13, allowed: true }));
  });

  it("a cap of 0 refuses the cloud", async () => {
    const ctx = moduleContext("runs");
    const result = await capCheck(ctx, { lane: "in_cloud", dailyCap: 0 });
    expect(result).toEqual(ok({ remaining: 0, allowed: false }));
  });

  it("the dailyCap input replaces the configuration", async () => {
    const ctx = moduleContext("runs");
    await seedCounter(ctx, today(), 3);
    const room = await capCheck(ctx, { lane: "in_cloud", dailyCap: 5 });
    expect(room).toEqual(ok({ remaining: 2, allowed: true }));
    const full = await capCheck(ctx, { lane: "in_cloud", dailyCap: 3 });
    expect(full).toEqual(ok({ remaining: 0, allowed: false }));
  });
});
