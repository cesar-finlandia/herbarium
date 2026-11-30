import { isErr, ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { missing } from "./common.js";
import { packAttributions, packSpecimenEntry } from "./op-export-record-pack-steps.js";
import type { In, Out } from "./types.js";

function storedAttributions(rows: Record<string, unknown>[]): string[] {
  const credits = new Set<string>();
  for (const row of rows) {
    const raw = String(row["credits"] ?? "");
    if (raw === "") continue;
    for (const credit of JSON.parse(raw) as string[]) credits.add(credit);
  }
  return [...credits];
}

async function packEntries(
  ctx: ModuleContext,
  dayLogId: string,
): Promise<Result<{
  log: Record<string, unknown>; specimens: Record<string, unknown>[];
  rows: Record<string, unknown>[];
}>> {
  const logs = await ctx.db.select("day_log", { id: dayLogId });
  if (logs.status !== "ok") throw new Error("records.db: select failed");
  const log = logs.value[0];
  if (log === undefined) return missing("day_log");
  const specs = await ctx.db.select("specimen", { day_log_id: dayLogId });
  if (specs.status !== "ok") throw new Error("records.db: select failed");
  const specimens: Record<string, unknown>[] = [];
  for (const specimen of specs.value) {
    const entry = await packSpecimenEntry(ctx, specimen);
    if (isErr(entry)) return entry;
    specimens.push(entry.value);
  }
  return ok({ log: log as Record<string, unknown>, specimens, rows: specs.value });
}

async function packTaxa(ctx: ModuleContext, ids: Set<string>): Promise<Result<string[]>> {
  const confs = await ctx.db.select("confirmation", {});
  if (confs.status !== "ok") throw new Error("records.db: select failed");
  const taxa = new Set<string>();
  for (const row of confs.value) {
    if (ids.has(String(row["specimen_id"]))) taxa.add(String(row["taxon_id"]));
  }
  return packAttributions(ctx, [...taxa]);
}

export async function exportRecordPack(
  ctx: ModuleContext,
  input: In<"export_record_pack">,
): Promise<Result<Out<"export_record_pack">>> {
  const entries = await packEntries(ctx, input.dayLogId);
  if (isErr(entries)) return entries;
  const ids = new Set(entries.value.specimens.map((entry) => String(entry["id"])));
  const credits = await packTaxa(ctx, ids);
  if (isErr(credits)) return credits;
  const kept = [...credits.value, ...storedAttributions(entries.value.rows)];
  const attributions = [...new Set(kept)].sort();
  const log = entries.value.log;
  const document = {
    format: "record-pack",
    version: 1,
    dayLog: {
      name: String(log["name"]),
      placeName: String(log["place_name"] ?? ""),
      day: String(log["day"]),
    },
    specimens: entries.value.specimens,
    attributions,
  };
  const bytes = new TextEncoder().encode(JSON.stringify(document, null, 2));
  const key = `exports/${input.dayLogId}-${input.opId}.json`;
  const put = await ctx.files.put(key, bytes, {
    contentType: "application/json",
    retentionClass: "until_deletion",
  });
  if (put.status === "error") return put;
  return ok({ fileRef: put.value.artifactId, bytes: bytes.length });
}
