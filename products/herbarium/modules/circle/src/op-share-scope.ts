import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";
import { selected } from "./common.js";
import { accountOwner, memberOf } from "./access.js";
import { caller } from "./who.js";

function bySince(first: Record<string, unknown>, second: Record<string, unknown>): number {
  return String(first["since"]) < String(second["since"]) ? -1 : 1;
}

export async function shareScope(
  ctx: ModuleContext,
  input: In<"share_scope">,
): Promise<Result<Out<"share_scope">>> {
  const me = caller(ctx);
  const inside =
    me !== null && (accountOwner(ctx) || (await memberOf(ctx, input.dayLogId, me.id)));
  if (!inside) return ok({ members: [], sensitiveWithheld: 0 });
  const members = await selected(ctx, "circle_member", { day_log_id: input.dayLogId });
  members.sort(bySince);
  const shared = await selected(ctx, "shared_record", { day_log_key: input.dayLogId });
  // Day logs are device-local: the module cannot tell an unknown id from a fresh
  // day-log with nothing shared yet, so an empty scope answers ok (circle 1.3.0,
  // CCR-032). Rows are still scoped to the caller's tenant by the store.
  return ok({
    members: members.map((row) => ({
      id: String(row["id"]),
      who: {
        displayName: String(row["display_name"]),
        role: row["role"] === "owner" ? "owner" : "member",
      },
      since: String(row["since"]),
    })),
    sensitiveWithheld: shared.filter((row) => row["sensitive"] === true).length,
  });
}
