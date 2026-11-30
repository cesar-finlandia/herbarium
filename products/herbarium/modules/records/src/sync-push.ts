import { isErr, ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { nowIso, unavailable } from "./common.js";
import { buildDocument, syncKeyOf } from "./sync-document.js";

async function waitingItems(ctx: ModuleContext): Promise<Record<string, unknown>[]> {
  const found = await ctx.db.select("sync_item", {});
  if (found.status !== "ok") throw new Error("records.db: push failed");
  return found.value
    .filter((row) => row["sent"] === false)
    .sort((a, b) => {
      if (String(a["queued_at"]) !== String(b["queued_at"])) {
        return String(a["queued_at"]) < String(b["queued_at"]) ? -1 : 1;
      }
      return String(a["id"]) < String(b["id"]) ? -1 : 1;
    });
}

async function nextRevision(
  ctx: ModuleContext,
  versions: Map<string, { revision: number; artifactId: string }>,
  specimen: Record<string, unknown>,
  key: string,
): Promise<number> {
  let revision = Number(specimen["revision"]);
  const seen = versions.get(key);
  if (seen !== undefined && seen.revision >= revision) {
    revision = seen.revision + 1;
    const bumped = await ctx.db.update("specimen", { id: String(specimen["id"]) }, { revision });
    if (bumped.status !== "ok") throw new Error("records.db: push failed");
  }
  return revision;
}

async function sendSpecimen(
  ctx: ModuleContext,
  versions: Map<string, { revision: number; artifactId: string }>,
  specimen: Record<string, unknown>,
): Promise<Result<boolean>> {
  const key = await syncKeyOf(ctx, "specimen", specimen);
  const revision = await nextRevision(ctx, versions, specimen, key);
  const built = await buildDocument(ctx, { ...specimen, revision });
  if (isErr(built)) return built;
  const bytes = new TextEncoder().encode(JSON.stringify(built.value));
  const put = await ctx.files.put(`sync/${key}/${revision}.json`, bytes, {
    contentType: "application/json",
    retentionClass: "until_deletion",
  });
  if (put.status === "error") return unavailable(put.error.userMessage, put.error.operatorDetail);
  return ok(true);
}

export async function pushWaiting(
  ctx: ModuleContext,
  versions: Map<string, { revision: number; artifactId: string }>,
  limit: number,
): Promise<Result<{ sent: number; pending: number }>> {
  const queue = (await waitingItems(ctx)).slice(0, limit);
  let sent = 0;
  for (const item of queue) {
    const found = await ctx.db.select("specimen", { id: item["specimen_id"] });
    if (found.status !== "ok") throw new Error("records.db: push failed");
    const specimen = found.value[0];
    const id = String(item["id"]);
    if (specimen === undefined) {
      const gone = await ctx.db.update("sync_item", { id }, { sent: true, sent_at: nowIso() });
      if (gone.status !== "ok") throw new Error("records.db: push failed");
      continue;
    }
    const delivered = await sendSpecimen(ctx, versions, specimen);
    if (isErr(delivered)) {
      if (sent === 0) return delivered;
      break;
    }
    const kept = await ctx.db.update("sync_item", { id }, { sent: true, sent_at: nowIso() });
    if (kept.status !== "ok") throw new Error("records.db: push failed");
    sent += 1;
  }
  return ok({ sent, pending: (await waitingItems(ctx)).length });
}
