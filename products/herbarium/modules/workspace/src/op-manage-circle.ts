import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as circleContract } from "../../circle/contract/index.js";
import { acceptToCircle, inviteToCircle, removeFromCircle } from "./op-manage-circle-steps.js";
import { dayRefOf } from "./circle-keys.js";
import { mapDownstream } from "./common.js";
import type { In, Out } from "./types.js";

type Scope = Pick<Out<"manage_circle">, "members" | "sensitiveWithheld">;

// Listing an empty circle is a normal state (a fresh account opens the circle
// page before anything is shared): the page renders exactly this, and answering
// it as ok keeps a routine visit from failing an HTTP request (E2E-43 F-43-12).
// Acting on a day log that does not exist stays an error, and the contract
// keeps `not_found` for those actions.
async function readScope(
  ctx: ModuleContext,
  dayLogId: string,
  action: string,
): Promise<Result<Scope>> {
  const scope = await ctx.client(circleContract).share_scope({ dayLogId });
  if (!isErr(scope)) return ok(scope.value);
  if (action === "list" && scope.error.class === "not_found") {
    return ok({ members: [], sensitiveWithheld: 0 });
  }
  return mapDownstream(scope);
}

async function invitationOf(
  ctx: ModuleContext,
  input: In<"manage_circle">,
  key: string,
): Promise<Result<{ invitationId: Out<"manage_circle">["invitationId"] }>> {
  if (input.action === "invite") {
    const invited = await inviteToCircle(ctx, { ...input, dayLogId: key });
    if (isErr(invited)) return invited;
    return ok({ invitationId: invited.value.invitationId });
  }
  if (input.action === "list") return ok({ invitationId: undefined });
  const acted =
    input.action === "accept"
      ? await acceptToCircle(ctx, input)
      : await removeFromCircle(ctx, input);
  if (isErr(acted)) return acted;
  return ok({ invitationId: undefined });
}

export async function manageCircle(
  ctx: ModuleContext,
  input: In<"manage_circle">,
): Promise<Result<Out<"manage_circle">>> {
  const ref = await dayRefOf(ctx, input.dayLogId);
  if (isErr(ref)) return ref;
  const key = ref.value?.key ?? input.dayLogId;
  const invitation = await invitationOf(ctx, input, key);
  if (isErr(invitation)) return invitation;
  const invitationId = invitation.value.invitationId;
  const scope = await readScope(ctx, key, input.action);
  if (isErr(scope)) return scope;
  const members = scope.value.members;
  const sensitiveWithheld = scope.value.sensitiveWithheld;
  return ok(
    invitationId === undefined
      ? { members, sensitiveWithheld }
      : { members, invitationId, sensitiveWithheld },
  );
}
