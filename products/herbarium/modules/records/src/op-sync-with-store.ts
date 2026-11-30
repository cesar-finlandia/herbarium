import { isErr, ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { unavailable } from "./common.js";
import { remoteVersions } from "./sync-document.js";
import { pullRemote } from "./sync-pull.js";
import { pushWaiting } from "./sync-push.js";
import type { In, Out } from "./types.js";

export async function syncWithStore(
  ctx: ModuleContext,
  input: In<"sync_with_store">,
): Promise<Result<Out<"sync_with_store">>> {
  const limit = input.limit ?? 25;
  const listed = await ctx.files.list("sync/");
  if (listed.status === "error") {
    return unavailable(listed.error.userMessage, listed.error.operatorDetail);
  }
  const versions = remoteVersions(listed.value);
  const pulled = await pullRemote(ctx, versions, limit);
  if (isErr(pulled)) return pulled;
  const pushed = await pushWaiting(ctx, versions, limit);
  if (isErr(pushed)) return pushed;
  return ok({
    sent: pushed.value.sent,
    pending: pushed.value.pending,
    received: pulled.value.received,
    unreadable: pulled.value.unreadable,
  });
}
