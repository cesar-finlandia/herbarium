import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { circleCount } from "../src/op-circle-count.js";
import { moduleContext } from "./support/context.js";

async function seedMember(ctx: ModuleContext, dayLogId: string, principalId: string, role: string): Promise<void> {
  const made = await ctx.db.insert("circle_member", { day_log_id: dayLogId, principal_id: principalId, display_name: principalId, role, since: "2026-11-24T09:00:00.000Z", op_id: `seed-${dayLogId}-${principalId}` });
  if (made.status !== "ok") throw new Error("expected a member insert");
}

describe("circleCount", () => {
  it("no circle gives 0", async () => {
    const result = await circleCount(moduleContext("circle"), {});
    expect(result).toEqual({ status: "ok", value: { circles: 0 } });
  });

  it("a day-log with one member counts once", async () => {
    const ctx = moduleContext("circle");
    await seedMember(ctx, "d-1", "p-ada", "owner");
    await seedMember(ctx, "d-1", "p-bo", "member");
    await seedMember(ctx, "d-1", "p-cy", "member");
    const result = await circleCount(ctx, {});
    expect(result).toEqual({ status: "ok", value: { circles: 1 } });
  });

  it("a day-log with only its owner does not count", async () => {
    const ctx = moduleContext("circle");
    await seedMember(ctx, "d-1", "p-ada", "owner");
    const result = await circleCount(ctx, {});
    expect(result).toEqual({ status: "ok", value: { circles: 0 } });
  });
});
