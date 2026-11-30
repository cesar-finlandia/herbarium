import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";
import { clash, inserted, nowIso, refuse, selected } from "./common.js";
import { caller } from "./who.js";

export async function validateRecord(
  ctx: ModuleContext,
  input: In<"validate_record">,
): Promise<Result<Out<"validate_record">>> {
  const me = caller(ctx);
  if (me === null) return refuse("no principal");
  const shared = (await selected(ctx, "shared_record", { record_key: input.specimenId }))[0];
  if (shared === undefined) return refuse("not shared");
  const member = (
    await selected(ctx, "circle_member", {
      day_log_id: String(shared["day_log_key"]),
      principal_id: me.id,
      role: "member",
    })
  )[0];
  if (member === undefined) return refuse("members only");
  const prior = (
    await selected(ctx, "validation", { specimen_id: input.specimenId, author_id: me.id })
  )[0];
  if (prior !== undefined) return clash("already validated");
  await inserted(ctx, "validation", {
    specimen_id: input.specimenId,
    author_id: me.id,
    author_name: me.name,
    occurred_at: nowIso(),
    op_id: input.opId,
  });
  const count = (await selected(ctx, "validation", { specimen_id: input.specimenId })).length;
  return ok({ validations: count });
}
