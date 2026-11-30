import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";
import { inserted, missing, nowIso, refuse, selected } from "./common.js";
import { caller } from "./who.js";
import { callerEmail } from "./access.js";

async function updated(
  ctx: ModuleContext,
  entity: string,
  where: Record<string, unknown>,
  patch: Record<string, unknown>,
): Promise<void> {
  const done = await ctx.db.update(entity, where, patch);
  if (done.status !== "ok") throw new Error(`circle.db: update ${entity} failed`);
}

export async function acceptInvitation(
  ctx: ModuleContext,
  input: In<"accept_invitation">,
): Promise<Result<Out<"accept_invitation">>> {
  const invitation = (
    await selected(ctx, "invitation", { id: input.invitationId })
  )[0];
  if (invitation === undefined) return missing("invitation");
  const me = caller(ctx);
  if (me === null) return refuse("no principal");
  const email = callerEmail(ctx);
  if (email !== String(invitation["email"])) return refuse("another address");
  if (invitation["status"] === "removed") return refuse("removed");
  const dayLogId = String(invitation["day_log_id"]);
  await updated(ctx, "invitation", { id: input.invitationId }, { status: "accepted" });
  const known = await selected(
    ctx,
    "circle_member",
    { day_log_id: dayLogId, principal_id: me.id },
  );
  if (known[0] === undefined) {
    await inserted(ctx, "circle_member", {
      day_log_id: dayLogId,
      principal_id: me.id,
      display_name: me.name,
      role: "member",
      since: nowIso(),
      op_id: input.opId,
      email,
    });
  }
  return ok({ dayLogId });
}
