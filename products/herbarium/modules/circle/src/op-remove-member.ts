import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";
import { missing, refuse, selected } from "./common.js";
import { caller } from "./who.js";

async function updated(
  ctx: ModuleContext,
  entity: string,
  where: Record<string, unknown>,
  patch: Record<string, unknown>,
): Promise<void> {
  const done = await ctx.db.update(entity, where, patch);
  if (done.status !== "ok") throw new Error(`circle.db: update ${entity} failed`);
}

async function deleted(
  ctx: ModuleContext,
  entity: string,
  where: Record<string, unknown>,
): Promise<void> {
  const done = await ctx.db.delete(entity, where);
  if (done.status !== "ok") throw new Error(`circle.db: delete ${entity} failed`);
}

export async function removeMember(
  ctx: ModuleContext,
  input: In<"remove_member">,
): Promise<Result<Out<"remove_member">>> {
  const me = caller(ctx);
  if (me === null) return refuse("no principal");
  const member = (await selected(ctx, "circle_member", { id: input.memberId }))[0];
  if (member === undefined) return missing("member");
  const dayLogId = String(member["day_log_id"]);
  const owner = await selected(
    ctx,
    "circle_member",
    { day_log_id: dayLogId, principal_id: me.id, role: "owner" },
  );
  if (owner[0] === undefined) return refuse("owner only");
  if (member["role"] === "owner") return refuse("the owner stays");
  await deleted(ctx, "circle_member", { id: input.memberId });
  const email = member["email"];
  if (typeof email === "string" && email !== "") {
    await updated(
      ctx,
      "invitation",
      { day_log_id: dayLogId, email },
      { status: "removed" },
    );
  }
  return ok({ removed: true });
}
