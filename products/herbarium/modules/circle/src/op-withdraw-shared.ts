import { isErr, ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";
import { refuse, selected } from "./common.js";
import { accountOwner } from "./access.js";
import { caller } from "./who.js";
import { dropPhotos } from "./shared-photos.js";

async function deleted(
  ctx: ModuleContext,
  entity: string,
  where: Record<string, unknown>,
): Promise<void> {
  const done = await ctx.db.delete(entity, where);
  if (done.status !== "ok") throw new Error(`circle.db: delete ${entity} failed`);
}

export async function withdrawShared(
  ctx: ModuleContext,
  input: In<"withdraw_shared">,
): Promise<Result<Out<"withdraw_shared">>> {
  const me = caller(ctx);
  if (me === null) return refuse("no principal");
  if (!accountOwner(ctx)) return refuse("owner only");
  const where = input.dayLogKey === undefined ? {} : { day_log_key: input.dayLogKey };
  const rows = await selected(ctx, "shared_record", where);
  let removed = 0;
  for (const row of rows) {
    const dropped = await dropPhotos(ctx, String(row["photos_json"] ?? "[]"));
    if (isErr(dropped)) return dropped;
    await deleted(ctx, "shared_record", { id: String(row["id"]) });
    removed += 1;
  }
  return ok({ removed });
}
