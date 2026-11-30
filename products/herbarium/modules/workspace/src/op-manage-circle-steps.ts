import type { ModuleContext } from "@fp/contract";
import { isErr, ok } from "@fp/kernel";
import { contract as circleContract } from "../../circle/contract/index.js";
import { mapDownstream, refuse } from "./common.js";
import type { In } from "./types.js";

export async function inviteToCircle(ctx: ModuleContext, input: In<"manage_circle">) {
  if (input.email === undefined || input.email.trim() === "") return refuse("email");
  const invited = await ctx.client(circleContract).invite_member({
    opId: input.opId,
    dayLogId: input.dayLogId,
    email: input.email,
  });
  if (isErr(invited)) return mapDownstream(invited);
  return ok({ invitationId: invited.value.invitationId });
}

export async function acceptToCircle(ctx: ModuleContext, input: In<"manage_circle">) {
  if (input.invitationId === undefined) return refuse("invitationId");
  const accepted = await ctx.client(circleContract).accept_invitation({
    opId: input.opId,
    invitationId: input.invitationId,
  });
  if (isErr(accepted)) return mapDownstream(accepted);
  return ok({});
}

export async function removeFromCircle(ctx: ModuleContext, input: In<"manage_circle">) {
  if (input.memberId === undefined) return refuse("memberId");
  const removed = await ctx.client(circleContract).remove_member({
    opId: input.opId,
    dayLogId: input.dayLogId,
    memberId: input.memberId,
  });
  if (isErr(removed)) return mapDownstream(removed);
  return ok({});
}
