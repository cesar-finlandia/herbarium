import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { nowIso, refuse } from "./common.js";
import type { In, Out } from "./types.js";

async function selected(
  ctx: ModuleContext,
  entity: string,
  where: Record<string, unknown>,
): Promise<Record<string, unknown>[]> {
  const found = await ctx.db.select(entity, where);
  if (found.status !== "ok") throw new Error(`settings.db: select ${entity} failed`);
  return found.value;
}

async function inserted(
  ctx: ModuleContext,
  entity: string,
  row: Record<string, unknown>,
): Promise<string> {
  const made = await ctx.db.insert(entity, row);
  if (made.status !== "ok") throw new Error(`settings.db: insert ${entity} failed`);
  return made.value.id;
}

export async function requestDeletion(
  ctx: ModuleContext,
  input: In<"request_deletion">,
): Promise<Result<Out<"request_deletion">>> {
  if (input.confirmation !== "DELETE MY ACCOUNT") return refuse("confirmation");
  const replay = (await selected(ctx, "deletion_request", { op_id: input.opId }))[0];
  if (replay !== undefined) {
    return ok({ requestId: String(replay["id"]), purgeAfter: String(replay["purge_after"]) });
  }
  const requestedAt = nowIso();
  const rawGrace = ctx.config["deletion_grace_days"];
  const graceOk = typeof rawGrace === "number" && Number.isInteger(rawGrace);
  const grace = graceOk ? (rawGrace as number) : 30;
  const purgeAt = new Date(new Date(requestedAt).getTime() + grace * 86400000).toISOString();
  const purgeAfter = `${purgeAt.slice(0, 19)}Z`;
  const requestId = await inserted(ctx, "deletion_request", {
    requested_at: requestedAt,
    purge_after: purgeAfter,
    status: "pending",
    op_id: input.opId,
  });
  return ok({ requestId, purgeAfter });
}
