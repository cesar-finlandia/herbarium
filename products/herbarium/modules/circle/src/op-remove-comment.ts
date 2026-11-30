import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";
import { missing, refuse, selected } from "./common.js";
import { caller } from "./who.js";
import { accountOwner } from "./access.js";

async function updated(
  ctx: ModuleContext,
  entity: string,
  where: Record<string, unknown>,
  patch: Record<string, unknown>,
): Promise<void> {
  const done = await ctx.db.update(entity, where, patch);
  if (done.status !== "ok") throw new Error(`circle.db: update ${entity} failed`);
}

export async function removeComment(
  ctx: ModuleContext,
  input: In<"remove_comment">,
): Promise<Result<Out<"remove_comment">>> {
  const comment = (await selected(ctx, "comment", { id: input.commentId }))[0];
  if (comment === undefined) return missing("comment");
  const me = caller(ctx);
  if (me === null) return refuse("no principal");
  if (comment["author_id"] !== me.id && !accountOwner(ctx)) return refuse("author or owner");
  if (comment["removed"] === true) return ok({ removed: false });
  await updated(ctx, "comment", { id: input.commentId }, { removed: true });
  return ok({ removed: true });
}
