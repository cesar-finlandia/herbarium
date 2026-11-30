import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";
import { clash, inserted, nowIso, refuse, selected } from "./common.js";
import { caller } from "./who.js";
import { callerEmail } from "./access.js";

export async function inviteMember(
  ctx: ModuleContext,
  input: In<"invite_member">,
): Promise<Result<Out<"invite_member">>> {
  const replay = (await selected(ctx, "invitation", { op_id: input.opId }))[0];
  if (replay !== undefined) return ok({ invitationId: String(replay["id"]) });
  const email = input.email.trim().toLowerCase();
  const parts = email.split("@");
  if (parts.length !== 2 || parts[0] === "" || parts[1] === "") return refuse("email");
  const me = caller(ctx);
  if (me === null) return refuse("no principal");
  const scope = { day_log_id: input.dayLogId };
  const open = { ...scope, email, status: "open" };
  const opened = await selected(ctx, "invitation", open);
  if (opened[0] !== undefined) return clash("already invited");
  const joined = await selected(ctx, "invitation", { ...scope, email, status: "accepted" });
  if (joined[0] !== undefined) return clash("already invited");
  const owned = { ...scope, role: "owner" };
  const owner = (await selected(ctx, "circle_member", owned))[0];
  if (owner === undefined) {
    const row = { ...owned, principal_id: me.id, display_name: me.name };
    await inserted(ctx, "circle_member", {
      ...row,
      since: nowIso(),
      op_id: input.opId,
      email: callerEmail(ctx),
    });
  }
  const made = await inserted(ctx, "invitation", {
    ...open, invited_by: me.id, created_at: nowIso(), op_id: input.opId,
  });
  const mail = { invitationId: made, dayLogId: input.dayLogId, email };
  await ctx.publish("circle.invitation_created", mail);
  return ok({ invitationId: made });
}
