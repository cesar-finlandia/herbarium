import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { missing, nowIso } from "./common.js";
import type { In, Out } from "./types.js";

async function pendingCount(ctx: ModuleContext): Promise<number> {
  const found = await ctx.db.select("sync_item", {});
  if (found.status !== "ok") throw new Error("records.db: select failed");
  return found.value.filter((row) => row["sent"] === false).length;
}

export async function queuePendingSync(
  ctx: ModuleContext,
  input: In<"queue_pending_sync">,
): Promise<Result<Out<"queue_pending_sync">>> {
  const found = await ctx.db.select("specimen", { id: input.specimenId });
  if (found.status !== "ok") throw new Error("records.db: select failed");
  const specimen = found.value[0];
  if (specimen === undefined) return missing("specimen");
  const replayed = await ctx.db.select("sync_item", { op_id: input.opId });
  if (replayed.status !== "ok") throw new Error("records.db: select failed");
  if (replayed.value[0] !== undefined) return ok({ pending: await pendingCount(ctx) });
  const open = await ctx.db.select("sync_item", { specimen_id: input.specimenId });
  if (open.status !== "ok") throw new Error("records.db: select failed");
  const waiting = open.value.find((row) => row["sent"] === false);
  if (waiting === undefined) {
    const made = await ctx.db.insert("sync_item", {
      specimen_id: input.specimenId,
      revision: Number(specimen["revision"]),
      queued_at: nowIso(),
      sent: false,
      sent_at: "",
      op_id: input.opId,
    });
    if (made.status !== "ok") throw new Error("records.db: insert failed");
  } else {
    await ctx.db.update("sync_item", { id: String(waiting["id"]) }, {
      revision: Number(specimen["revision"]),
      op_id: input.opId,
    });
  }
  return ok({ pending: await pendingCount(ctx) });
}
