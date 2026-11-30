import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { postComment } from "../src/op-post-comment.js";
import { moduleContext, withPrincipal } from "./support/context.js";

async function rows(ctx: ModuleContext, entity: string, where: Record<string, unknown>): Promise<Record<string, unknown>[]> {
  const found = await ctx.db.select(entity, where);
  if (found.status !== "ok") throw new Error("expected a select");
  return found.value;
}

async function seed(ctx: ModuleContext, entity: string, row: Record<string, unknown>): Promise<void> {
  const made = await ctx.db.insert(entity, row);
  if (made.status !== "ok") throw new Error("expected an insert");
}

describe("postComment", () => {
  it("a comment is stored and returned as an activity event of kind comment", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-ada", { name: "Ada", role: "owner" });
    const result = await postComment(ctx, { opId: "op-1", specimenId: "s-1", text: "One sentence." });
    if (result.status !== "ok") throw new Error("expected a comment");
    expect(result.value.event).toEqual({ id: result.value.event.id, who: { kind: "comment", actor: "Ada", at: result.value.event.who.at }, what: { text: "One sentence.", specimenId: "s-1" } });
    expect((await rows(ctx, "comment", { id: result.value.event.id }))[0]).toMatchObject({ specimen_id: "s-1", text: "One sentence.", author_id: "p-ada", removed: false });
  });

  it("a member of the shared day-log may comment", async () => {
    const ctx = moduleContext("circle");
    await seed(ctx, "shared_record", { record_key: "s-1", day_log_key: "d-1" });
    await seed(ctx, "circle_member", { day_log_id: "d-1", principal_id: "p-bo", role: "member" });
    const result = await postComment(withPrincipal(ctx, "p-bo"), { opId: "op-1", specimenId: "s-1", text: "One sentence." });
    expect(result.status).toBe("ok");
  });

  it("a person outside the circle is refused", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-noone");
    const result = await postComment(ctx, { opId: "op-1", specimenId: "s-1", text: "One sentence." });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("circle.rejected");
  });

  it("an empty text is refused", async () => {
    const result = await postComment(withPrincipal(moduleContext("circle"), "p-ada"), { opId: "op-1", specimenId: "s-1", text: "   " });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("circle.rejected");
  });

  it("the author's name is the principal name from the configuration", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-ada", { name: "Ada", role: "owner" });
    const result = await postComment(ctx, { opId: "op-1", specimenId: "s-1", text: "One sentence." });
    if (result.status !== "ok") throw new Error("expected a comment");
    expect(result.value.event.who.actor).toBe("Ada");
  });

  it("the same operation id returns the same event", async () => {
    const ctx = withPrincipal(moduleContext("circle"), "p-ada", { role: "owner" });
    const first = await postComment(ctx, { opId: "op-1", specimenId: "s-1", text: "One sentence." });
    const second = await postComment(ctx, { opId: "op-1", specimenId: "s-1", text: "Another sentence." });
    if (first.status !== "ok" || second.status !== "ok") throw new Error("expected comments");
    expect(second.value).toEqual(first.value);
    expect(await rows(ctx, "comment", {})).toHaveLength(1);
  });
});
