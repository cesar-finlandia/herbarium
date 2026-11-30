import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { acceptInvitation } from "../src/op-accept-invitation.js";
import { inviteMember } from "../src/op-invite-member.js";
import { postComment } from "../src/op-post-comment.js";
import { removeComment } from "../src/op-remove-comment.js";
import { moduleContext, withPrincipal } from "./support/context.js";

async function join(ctx: ModuleContext, dayLogId: string, email: string, principalId: string): Promise<void> {
  const invited = await inviteMember(ctx, { opId: `op-invite-${email}`, dayLogId, email });
  if (invited.status !== "ok") throw new Error("expected an invitation");
  const accepted = await acceptInvitation(withPrincipal(ctx, principalId, { email }), { opId: `op-accept-${email}`, invitationId: invited.value.invitationId });
  if (accepted.status !== "ok") throw new Error("expected a member");
}

async function posted(ctx: ModuleContext, principalId: string, opId: string, text: string): Promise<string> {
  const result = await postComment(withPrincipal(ctx, principalId, { role: "owner" }), { opId, specimenId: "s-1", text });
  if (result.status !== "ok") throw new Error("expected a comment");
  return result.value.event.id;
}

async function removedFlag(ctx: ModuleContext, commentId: string): Promise<unknown> {
  const found = await ctx.db.select("comment", { id: commentId });
  if (found.status !== "ok" || found.value[0] === undefined) throw new Error("expected a comment row");
  return found.value[0]["removed"];
}

describe("removeComment", () => {
  it("the author removes a comment", async () => {
    const ctx = moduleContext("circle");
    const commentId = await posted(ctx, "p-ada", "op-1", "One sentence.");
    const result = await removeComment(withPrincipal(ctx, "p-ada"), { opId: "op-2", commentId });
    if (result.status !== "ok") throw new Error("expected a removal");
    expect(result.value).toEqual({ removed: true });
    expect(await removedFlag(ctx, commentId)).toBe(true);
  });

  it("an owner removes another person's comment", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-owner", { role: "owner" });
    await join(ctx, "d-1", "friend@example.com", "p-friend");
    const commentId = await posted(ctx, "p-friend", "op-1", "One sentence.");
    const result = await removeComment(ctx, { opId: "op-2", commentId });
    if (result.status !== "ok") throw new Error("expected a removal");
    expect(result.value).toEqual({ removed: true });
  });

  it("a member cannot remove another member's comment", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-owner", { role: "owner" });
    await join(ctx, "d-1", "one@example.com", "p-one");
    await join(ctx, "d-1", "two@example.com", "p-two");
    const commentId = await posted(ctx, "p-one", "op-1", "One sentence.");
    const result = await removeComment(withPrincipal(ctx, "p-two"), { opId: "op-2", commentId });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("circle.rejected");
    expect(await removedFlag(ctx, commentId)).toBe(false);
  });

  it("an unknown comment is not_found", async () => {
    const result = await removeComment(withPrincipal(moduleContext("circle"), "p-ada", { role: "owner" }), { opId: "op-1", commentId: "no-such-comment" });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("circle.not_found");
  });

  it("a removed comment is not removed twice", async () => {
    const ctx = moduleContext("circle");
    const author = withPrincipal(ctx, "p-ada");
    const commentId = await posted(ctx, "p-ada", "op-1", "One sentence.");
    const first = await removeComment(author, { opId: "op-2", commentId });
    const second = await removeComment(author, { opId: "op-3", commentId });
    if (first.status !== "ok" || second.status !== "ok") throw new Error("expected removals");
    expect(first.value).toEqual({ removed: true });
    expect(second.value).toEqual({ removed: false });
  });
});
