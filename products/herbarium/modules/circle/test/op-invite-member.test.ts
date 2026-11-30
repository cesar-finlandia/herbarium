import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { ok } from "@fp/kernel";
import { inviteMember } from "../src/op-invite-member.js";
import { moduleContext, withPrincipal } from "./support/context.js";

async function rows(ctx: ModuleContext, entity: string, where: Record<string, unknown>): Promise<Record<string, unknown>[]> {
  const found = await ctx.db.select(entity, where);
  if (found.status !== "ok") throw new Error("expected a select");
  return found.value;
}

describe("inviteMember", () => {
  it("an invitation is stored open and the first inviter becomes the owner", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-owner", { name: "Owner", email: "Owner@Example.com" });
    const result = await inviteMember(ctx, { opId: "op-1", dayLogId: "d-1", email: "Friend@Example.com" });
    if (result.status !== "ok") throw new Error("expected an invitation");
    expect(result.value.invitationId).not.toBe("");
    expect((await rows(ctx, "invitation", { id: result.value.invitationId }))[0]).toMatchObject({ day_log_id: "d-1", email: "friend@example.com", status: "open" });
    expect(await rows(ctx, "circle_member", { day_log_id: "d-1", role: "owner" })).toMatchObject([{ principal_id: "p-owner", display_name: "Owner", email: "owner@example.com" }].map((row) => expect.objectContaining(row)));
  });

  it("an invalid address is refused", async () => {
    const result = await inviteMember(moduleContext("circle"), { opId: "op-1", dayLogId: "d-1", email: "not-an-email" });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("circle.rejected");
  });

  it("inviting the same address twice is a conflict", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-owner");
    const first = await inviteMember(ctx, { opId: "op-1", dayLogId: "d-1", email: "friend@example.com" });
    if (first.status !== "ok") throw new Error("expected an invitation");
    const second = await inviteMember(ctx, { opId: "op-2", dayLogId: "d-1", email: "friend@example.com" });
    expect(second.status).toBe("error");
    if (second.status === "error") expect(second.error.code).toBe("circle.conflict");
  });

  it("the event circle.invitation_created is published once with the address", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-owner");
    const events: { event: string; payload: unknown }[] = [];
    const capturing = { ...ctx, publish: (async (event: string, payload: unknown) => { events.push({ event, payload }); return ok({ delivered: 1, failed: 0 }); }) as ModuleContext["publish"] } as ModuleContext;
    const result = await inviteMember(capturing, { opId: "op-1", dayLogId: "d-1", email: "friend@example.com" });
    if (result.status !== "ok") throw new Error("expected an invitation");
    expect(events).toEqual([{ event: "circle.invitation_created", payload: { invitationId: result.value.invitationId, dayLogId: "d-1", email: "friend@example.com" } }]);
  });

  it("the same operation id returns the same invitation", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-owner");
    const first = await inviteMember(ctx, { opId: "op-1", dayLogId: "d-1", email: "friend@example.com" });
    const second = await inviteMember(ctx, { opId: "op-1", dayLogId: "d-1", email: "other@example.com" });
    if (first.status !== "ok" || second.status !== "ok") throw new Error("expected invitations");
    expect(second.value.invitationId).toBe(first.value.invitationId);
    expect(await rows(ctx, "invitation", { day_log_id: "d-1" })).toHaveLength(1);
  });
});
