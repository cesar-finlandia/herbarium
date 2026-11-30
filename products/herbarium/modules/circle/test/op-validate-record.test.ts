import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { validateRecord } from "../src/op-validate-record.js";
import { moduleContext, withPrincipal } from "./support/context.js";

async function seed(ctx: ModuleContext, entity: string, row: Record<string, unknown>): Promise<void> {
  const made = await ctx.db.insert(entity, row);
  if (made.status !== "ok") throw new Error("expected an insert");
}

async function seedMember(ctx: ModuleContext, principalId: string, role: string): Promise<void> {
  await seed(ctx, "circle_member", { day_log_id: "d-1", principal_id: principalId, display_name: principalId, role, since: "2026-11-24T09:00:00.000Z", op_id: `seed-${principalId}` });
  await seed(ctx, "shared_record", { record_key: "s-1", day_log_key: "d-1" });
}

describe("validateRecord", () => {
  it("a member's validation is counted", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-ada");
    await seedMember(ctx, "p-ada", "member");
    const result = await validateRecord(ctx, { opId: "op-1", specimenId: "s-1" });
    expect(result).toEqual({ status: "ok", value: { validations: 1 } });
  });

  it("two members give 2", async () => {
    const ctx = moduleContext("circle");
    await seedMember(ctx, "p-ada", "member");
    await seedMember(ctx, "p-bo", "member");
    await validateRecord(withPrincipal(ctx, "p-ada"), { opId: "op-1", specimenId: "s-1" });
    const result = await validateRecord(withPrincipal(ctx, "p-bo"), { opId: "op-2", specimenId: "s-1" });
    expect(result).toEqual({ status: "ok", value: { validations: 2 } });
  });

  it("the same member twice is a conflict", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-ada");
    await seedMember(ctx, "p-ada", "member");
    await validateRecord(ctx, { opId: "op-1", specimenId: "s-1" });
    const result = await validateRecord(ctx, { opId: "op-2", specimenId: "s-1" });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("circle.conflict");
  });

  it("the owner is refused", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-ada");
    await seedMember(ctx, "p-ada", "owner");
    const result = await validateRecord(ctx, { opId: "op-1", specimenId: "s-1" });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("circle.rejected");
  });

  it("a person outside the circle is refused", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-noone");
    await seedMember(ctx, "p-ada", "member");
    const result = await validateRecord(ctx, { opId: "op-1", specimenId: "s-1" });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("circle.rejected");
  });

  it("a record that is not shared is refused", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-ada");
    await seed(ctx, "circle_member", { day_log_id: "d-1", principal_id: "p-ada", display_name: "p-ada", role: "member", since: "2026-11-24T09:00:00.000Z", op_id: "seed-p-ada" });
    const result = await validateRecord(ctx, { opId: "op-1", specimenId: "s-9" });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("circle.rejected");
  });
});
