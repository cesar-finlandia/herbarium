import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { acceptInvitation } from "../src/op-accept-invitation.js";
import { inviteMember } from "../src/op-invite-member.js";
import { removeMember } from "../src/op-remove-member.js";
import { moduleContext, withPrincipal } from "./support/context.js";

async function invited(ctx: ModuleContext, dayLogId: string, email: string): Promise<string> {
  const result = await inviteMember(ctx, { opId: `op-invite-${email}`, dayLogId, email });
  if (result.status !== "ok") throw new Error("expected an invitation");
  return result.value.invitationId;
}

function asMember(ctx: ModuleContext, principalId: string, email: string): ModuleContext {
  return withPrincipal(ctx, principalId, { name: principalId, email });
}

async function rows(ctx: ModuleContext, entity: string, where: Record<string, unknown>): Promise<Record<string, unknown>[]> {
  const found = await ctx.db.select(entity, where);
  if (found.status !== "ok") throw new Error("expected a select");
  return found.value;
}

describe("acceptInvitation", () => {
  it("accepting joins the circle as a member", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-owner");
    const invitationId = await invited(ctx, "d-1", "friend@example.com");
    const result = await acceptInvitation(asMember(ctx, "p-friend", "friend@example.com"), { opId: "op-1", invitationId });
    if (result.status !== "ok") throw new Error("expected a day log");
    expect(result.value).toEqual({ dayLogId: "d-1" });
    expect(await rows(ctx, "circle_member", { day_log_id: "d-1", principal_id: "p-friend" })).toMatchObject([{ role: "member", display_name: "p-friend", email: "friend@example.com" }].map((row) => expect.objectContaining(row)));
  });

  it("accepting twice keeps one member row", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-owner");
    const invitationId = await invited(ctx, "d-1", "friend@example.com");
    const friend = asMember(ctx, "p-friend", "friend@example.com");
    const first = await acceptInvitation(friend, { opId: "op-1", invitationId });
    const second = await acceptInvitation(friend, { opId: "op-2", invitationId });
    if (first.status !== "ok" || second.status !== "ok") throw new Error("expected day logs");
    expect(second.value).toEqual({ dayLogId: "d-1" });
    expect(await rows(ctx, "circle_member", { day_log_id: "d-1", principal_id: "p-friend" })).toHaveLength(1);
  });

  it("another address cannot accept", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-owner");
    const invitationId = await invited(ctx, "d-1", "friend@example.com");
    const result = await acceptInvitation(asMember(ctx, "p-other", "other@example.com"), { opId: "op-1", invitationId });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("circle.rejected");
    expect(await rows(ctx, "circle_member", { day_log_id: "d-1", principal_id: "p-other" })).toHaveLength(0);
  });

  it("a removed member cannot accept the old invitation again", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-owner");
    const invitationId = await invited(ctx, "d-1", "friend@example.com");
    const friend = asMember(ctx, "p-friend", "friend@example.com");
    const joined = await acceptInvitation(friend, { opId: "op-1", invitationId });
    if (joined.status !== "ok") throw new Error("expected a member");
    const members = await rows(ctx, "circle_member", { day_log_id: "d-1", principal_id: "p-friend" });
    const removed = await removeMember(ctx, { opId: "op-2", dayLogId: "d-1", memberId: String(members[0]?.["id"]) });
    if (removed.status !== "ok") throw new Error("expected a removal");
    const again = await acceptInvitation(friend, { opId: "op-3", invitationId });
    expect(again.status).toBe("error");
    if (again.status === "error") expect(again.error.code).toBe("circle.rejected");
    expect(await rows(ctx, "circle_member", { day_log_id: "d-1", principal_id: "p-friend" })).toHaveLength(0);
  });

  it("an unknown invitation is not_found", async () => {
    const result = await acceptInvitation(moduleContext("circle"), { opId: "op-1", invitationId: "no-such-invitation" });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("circle.not_found");
  });

  it("an anonymous caller is refused", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-owner");
    const invitationId = await invited(ctx, "d-1", "friend@example.com");
    const anonymous = { ...ctx, correlation: { ...ctx.correlation, principalId: null as never } } as unknown as ModuleContext;
    const result = await acceptInvitation(anonymous, { opId: "op-1", invitationId });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("circle.rejected");
  });
});
