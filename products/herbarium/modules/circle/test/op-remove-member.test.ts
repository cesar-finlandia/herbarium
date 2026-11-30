import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { acceptInvitation } from "../src/op-accept-invitation.js";
import { inviteMember } from "../src/op-invite-member.js";
import { removeMember } from "../src/op-remove-member.js";
import { moduleContext, withPrincipal } from "./support/context.js";

async function join(ctx: ModuleContext, dayLogId: string, email: string, principalId: string): Promise<string> {
  const invited = await inviteMember(ctx, { opId: `op-invite-${email}`, dayLogId, email });
  if (invited.status !== "ok") throw new Error("expected an invitation");
  const accepted = await acceptInvitation(withPrincipal(ctx, principalId, { email }), { opId: `op-accept-${email}`, invitationId: invited.value.invitationId });
  if (accepted.status !== "ok") throw new Error("expected a member");
  return memberId(ctx, dayLogId, principalId);
}

async function memberId(ctx: ModuleContext, dayLogId: string, principalId: string): Promise<string> {
  const found = await ctx.db.select("circle_member", { day_log_id: dayLogId, principal_id: principalId });
  if (found.status !== "ok" || found.value[0] === undefined) throw new Error("expected a member row");
  return String(found.value[0]["id"]);
}

async function memberRows(ctx: ModuleContext, dayLogId: string): Promise<Record<string, unknown>[]> {
  const found = await ctx.db.select("circle_member", { day_log_id: dayLogId });
  if (found.status !== "ok") throw new Error("expected a select");
  return found.value;
}

describe("removeMember", () => {
  it("the owner removes a member", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-owner");
    const friendId = await join(ctx, "d-1", "friend@example.com", "p-friend");
    const result = await removeMember(ctx, { opId: "op-1", dayLogId: "d-1", memberId: friendId });
    if (result.status !== "ok") throw new Error("expected a removal");
    expect(result.value).toEqual({ removed: true });
    expect(await memberRows(ctx, "d-1")).toHaveLength(1);
    const found = await ctx.db.select("invitation", { day_log_id: "d-1", email: "friend@example.com" });
    if (found.status !== "ok") throw new Error("expected a select");
    expect(found.value.map((row) => row["status"])).toEqual(["removed"]);
  });

  it("a member cannot remove another member", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-owner");
    await join(ctx, "d-1", "one@example.com", "p-one");
    const twoId = await join(ctx, "d-1", "two@example.com", "p-two");
    const result = await removeMember(withPrincipal(ctx, "p-one"), { opId: "op-1", dayLogId: "d-1", memberId: twoId });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("circle.rejected");
    expect(await memberRows(ctx, "d-1")).toHaveLength(3);
  });

  it("the owner cannot remove the owner", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-owner");
    await join(ctx, "d-1", "friend@example.com", "p-friend");
    const ownerId = await memberId(ctx, "d-1", "p-owner");
    const result = await removeMember(ctx, { opId: "op-1", dayLogId: "d-1", memberId: ownerId });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("circle.rejected");
    expect(await memberRows(ctx, "d-1")).toHaveLength(2);
  });

  it("an unknown member is not_found", async () => {
    const result = await removeMember(withPrincipal(moduleContext("circle"), "p-owner"), { opId: "op-1", dayLogId: "d-1", memberId: "no-such-member" });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("circle.not_found");
  });
});
