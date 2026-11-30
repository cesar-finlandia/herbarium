import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { ArtifactId, Result } from "@fp/kernel";
import { unavailable } from "./common.js";
import { applyDocument } from "./sync-apply.js";
import { SyncDocument } from "./sync-document.js";
import type { SyncDocumentValue } from "./sync-document.js";

function readDocument(
  bytes: Uint8Array, syncKey: string, revision: number,
): SyncDocumentValue | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return undefined;
  }
  const checked = SyncDocument.safeParse(parsed);
  if (!checked.success) return undefined;
  if (checked.data.syncKey !== syncKey || checked.data.revision !== revision) return undefined;
  return checked.data;
}

async function isSettled(
  ctx: ModuleContext,
  row: Record<string, unknown> | undefined,
  revision: number,
): Promise<boolean> {
  if (row === undefined) return false;
  if (Number(row["revision"]) >= revision) return true;
  const waiting = await ctx.db.select("sync_item", { specimen_id: String(row["id"]) });
  if (waiting.status !== "ok") throw new Error("records.db: pull failed");
  return waiting.value.some((item) => item["sent"] === false);
}

export async function pullRemote(
  ctx: ModuleContext,
  versions: Map<string, { revision: number; artifactId: string }>,
  limit: number,
): Promise<Result<{ received: number; unreadable: number }>> {
  const ordered = [...versions.entries()].sort(([left], [right]) => (left < right ? -1 : 1));
  let received = 0;
  let unreadable = 0;
  for (const [syncKey, entry] of ordered) {
    if (received + unreadable >= limit) break;
    const local = await ctx.db.select("specimen", { sync_key: syncKey });
    if (local.status !== "ok") throw new Error("records.db: pull failed");
    if (await isSettled(ctx, local.value[0], entry.revision)) continue;
    const body = await ctx.files.get(entry.artifactId as ArtifactId);
    if (body.status === "error") {
      return unavailable(body.error.userMessage, body.error.operatorDetail);
    }
    const document = readDocument(body.value, syncKey, entry.revision);
    if (document === undefined) {
      unreadable += 1;
      continue;
    }
    await applyDocument(ctx, document);
    received += 1;
  }
  return ok({ received, unreadable });
}
