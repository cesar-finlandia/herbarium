import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { shareScope } from "../src/op-share-scope.js";
import { moduleContext, withPrincipal } from "./support/context.js";

async function seed(ctx: ModuleContext, entity: string, row: Record<string, unknown>): Promise<string> {
  const made = await ctx.db.insert(entity, row);
  if (made.status !== "ok") throw new Error("expected an insert");
  return made.value.id;
}

async function seedMember(ctx: ModuleContext, principalId: string, role: string, since: string): Promise<string> {
  return seed(ctx, "circle_member", { day_log_id: "d-1", principal_id: principalId, display_name: `${principalId}-name`, role, since, op_id: `seed-${principalId}` });
}

async function seedShared(ctx: ModuleContext, key: string, sensitive: boolean): Promise<void> {
  await seed(ctx, "shared_record", { record_key: key, day_log_key: "d-1", sensitive });
}

function owner(ctx: ModuleContext): ModuleContext {
  return withPrincipal(ctx, "p-owner", { name: "Owner", role: "owner" });
}

describe("shareScope", () => {
  it("members are listed with role and join time", async () => {
    const ctx = moduleContext("circle");
    const ownerId = await seedMember(ctx, "p-ada", "owner", "2026-11-24T09:00:00.000Z");
    const memberId = await seedMember(ctx, "p-bo", "member", "2026-11-24T09:01:00.000Z");
    await seedShared(ctx, "s-1", false);
    const result = await shareScope(owner(ctx), { dayLogId: "d-1" });
    expect(result).toEqual({
      status: "ok",
      value: {
        members: [
          { id: ownerId, who: { displayName: "p-ada-name", role: "owner" }, since: "2026-11-24T09:00:00.000Z" },
          { id: memberId, who: { displayName: "p-bo-name", role: "member" }, since: "2026-11-24T09:01:00.000Z" },
        ],
        sensitiveWithheld: 0,
      },
    });
  });

  it("sensitive shared records are counted as withheld", async () => {
    const ctx = owner(moduleContext("circle"));
    await seedMember(ctx, "p-ada", "owner", "2026-11-24T09:00:00.000Z");
    await seedShared(ctx, "s-1", true);
    await seedShared(ctx, "s-2", false);
    await seedShared(ctx, "s-3", true);
    const result = await shareScope(ctx, { dayLogId: "d-1" });
    if (result.status !== "ok") throw new Error("expected a scope");
    expect(result.value.sensitiveWithheld).toBe(2);
  });

  it("a day-log with nothing answers ok with empty lists (CCR-032)", async () => {
    const result = await shareScope(owner(moduleContext("circle")), { dayLogId: "d-1" });
    expect(result).toEqual({ status: "ok", value: { members: [], sensitiveWithheld: 0 } });
  });

  it("a person outside the day-log gets empty lists", async () => {
    const ctx = moduleContext("circle");
    await seedMember(ctx, "p-ada", "owner", "2026-11-24T09:00:00.000Z");
    await seedShared(ctx, "s-1", true);
    const outsider = await shareScope(withPrincipal(ctx, "p-out"), { dayLogId: "d-1" });
    const anonymous = await shareScope(moduleContext("circle"), { dayLogId: "d-1" });
    expect(outsider).toEqual({ status: "ok", value: { members: [], sensitiveWithheld: 0 } });
    expect(anonymous).toEqual({ status: "ok", value: { members: [], sensitiveWithheld: 0 } });
  });
});
