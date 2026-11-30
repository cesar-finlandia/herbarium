import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { unavailable } from "./common.js";
import type { In, Out } from "./types.js";

const TABLES = [
  "sync_item",
  "outing_target",
  "confirmation",
  "trait_record",
  "photo",
  "specimen",
  "day_log",
];

async function clearExports(ctx: ModuleContext): Promise<void> {
  const listed = await ctx.files.list("exports/");
  const remove = ctx.files.remove;
  if (listed.status === "error" || remove === undefined) return;
  for (const ref of listed.value) {
    await remove(ref.artifactId);
  }
}

export async function deleteRecords(
  ctx: ModuleContext,
  input: In<"delete_records">,
): Promise<Result<Out<"delete_records">>> {
  void input;
  const listed = await ctx.files.list("sync/");
  if (listed.status === "error") {
    return unavailable(listed.error.userMessage, listed.error.operatorDetail);
  }
  const remove = ctx.files.remove;
  if (remove !== undefined) {
    for (const ref of listed.value) {
      const gone = await remove(ref.artifactId);
      if (gone.status === "error") {
        return unavailable(gone.error.userMessage, gone.error.operatorDetail);
      }
    }
  }
  let removed = 0;
  for (const entity of TABLES) {
    const done = await ctx.db.delete(entity, {});
    if (done.status !== "ok") throw new Error("records.db: delete failed");
    removed += done.value.deleted;
  }
  await clearExports(ctx);
  return ok({ removed });
}
