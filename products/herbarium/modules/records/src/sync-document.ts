import { z } from "zod";
import { isErr, ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { contract as placesContract } from "../../places/contract/index.js";
import { missing } from "./common.js";

const SyncPhoto = z
  .object({ ref: z.string(), organ: z.string(), width: z.number(), height: z.number() })
  .strict();

const SyncTrait = z
  .object({
    trait: z.string(), value: z.string(), unit: z.string(), lane: z.string(),
    model: z.string(), costMicros: z.number(), callId: z.string(), at: z.string(),
  })
  .strict();

const SyncConfirmation = z
  .object({
    taxonId: z.string(), rank: z.string(), name: z.string(),
    family: z.string(), at: z.string(),
  })
  .strict();

export const SyncDocument = z
  .object({
    format: z.literal("herbarium-sync"),
    version: z.literal(1),
    syncKey: z.string().min(1).max(64),
    revision: z.number().int().positive(),
    dayLog: z
      .object({ syncKey: z.string(), name: z.string(), placeName: z.string(), day: z.string() })
      .strict(),
    specimen: z
      .object({
        createdAt: z.string(), state: z.string(), sensitive: z.boolean(),
        cloudAllowed: z.boolean(), lane: z.string(), name: z.string(), rank: z.string(),
        taxonId: z.string(), family: z.string(), tieResolved: z.boolean(),
        tieLane: z.string(), rejectNote: z.string(), photoCount: z.number().int().min(0),
      })
      .strict(),
    photos: z.array(SyncPhoto).max(6),
    traits: z.array(SyncTrait).max(200),
    confirmations: z.array(SyncConfirmation).max(50),
    cell: z.string(),
    credits: z.array(z.string()).max(100),
  })
  .strict();

export type SyncDocumentValue = z.infer<typeof SyncDocument>;

const KEY_PATTERN = /^(?:records\/)?sync\/([^/]+)\/([0-9]+)\.json$/;

export function remoteVersions(
  refs: { key: string; artifactId: string }[],
): Map<string, { revision: number; artifactId: string }> {
  const versions = new Map<string, { revision: number; artifactId: string }>();
  for (const ref of refs) {
    const match = KEY_PATTERN.exec(ref.key);
    if (match === null) continue;
    const key = match[1] as string;
    const revision = Number(match[2]);
    const seen = versions.get(key);
    if (seen === undefined || revision > seen.revision) {
      versions.set(key, { revision, artifactId: ref.artifactId });
    }
  }
  return versions;
}

export async function syncKeyOf(
  ctx: ModuleContext,
  entity: "day_log" | "specimen",
  row: Record<string, unknown>,
): Promise<string> {
  const stored = row["sync_key"];
  if (typeof stored === "string" && stored !== "") return stored;
  const key = crypto.randomUUID();
  const written = await ctx.db.update(entity, { id: String(row["id"]) }, { sync_key: key });
  if (written.status !== "ok") throw new Error("records.db: update failed");
  return key;
}

function str(value: unknown): string {
  return String(value ?? "");
}

function specimenPart(specimen: Record<string, unknown>): SyncDocumentValue["specimen"] {
  return {
    createdAt: str(specimen["created_at"]), state: str(specimen["state"]),
    sensitive: specimen["sensitive"] === true, cloudAllowed: specimen["cloud_allowed"] === true,
    lane: str(specimen["lane"]), name: str(specimen["name"]), rank: str(specimen["rank"]),
    taxonId: str(specimen["taxon_id"]), family: str(specimen["family"]),
    tieResolved: specimen["tie_resolved"] === true, tieLane: str(specimen["tie_lane"]),
    rejectNote: str(specimen["reject_note"]), photoCount: Number(specimen["photo_count"]),
  };
}

function photoEntries(rows: Record<string, unknown>[]): SyncDocumentValue["photos"] {
  return rows.map((row) => ({
    ref: str(row["ref"]), organ: str(row["organ"]),
    width: Number(row["width"]), height: Number(row["height"]),
  }));
}

function traitEntries(rows: Record<string, unknown>[]): SyncDocumentValue["traits"] {
  return rows.map((row) => ({
    trait: str(row["trait"]), value: str(row["value"]), unit: str(row["unit"]),
    lane: str(row["lane"]), model: str(row["model"]),
    costMicros: Number(row["cost_micros"]), callId: str(row["call_id"]), at: str(row["at"]),
  }));
}

function confirmationEntries(rows: Record<string, unknown>[]): SyncDocumentValue["confirmations"] {
  return rows.map((row) => ({
    taxonId: str(row["taxon_id"]), rank: str(row["rank"]),
    name: str(row["name"]), family: str(row["family"]), at: str(row["at"]),
  }));
}

function storedCredits(specimen: Record<string, unknown>): string[] {
  const raw = str(specimen["credits"]);
  if (raw === "") return [];
  return JSON.parse(raw) as string[];
}

async function keyCredits(
  ctx: ModuleContext,
  rows: Record<string, unknown>[],
): Promise<Result<Set<string>>> {
  const credits = new Set<string>();
  for (const row of rows) {
    const taxonId = str(row["taxon_id"]);
    if (taxonId === "") continue;
    const page = await ctx.client(keysContract).get_species({ taxonId });
    if (isErr(page)) {
      if (page.error.code === "keys.not_found") continue;
      return page;
    }
    for (const credit of page.value.page.credits) credits.add(credit);
  }
  return ok(credits);
}

async function docCell(
  ctx: ModuleContext,
  specimen: Record<string, unknown>,
): Promise<Result<string>> {
  const coarse = ctx.client(placesContract);
  const found = await coarse.coarse_point({ specimenId: String(specimen["id"]) });
  if (found.status === "error") {
    if (found.error.code === "places.not_found") return ok(str(specimen["cell"]));
    return found;
  }
  return ok(found.value.cell);
}

async function docCredits(
  ctx: ModuleContext,
  confirmations: Record<string, unknown>[],
  specimen: Record<string, unknown>,
): Promise<Result<string[]>> {
  const credits = await keyCredits(ctx, confirmations);
  if (isErr(credits)) return credits;
  for (const credit of storedCredits(specimen)) credits.value.add(credit);
  return ok([...credits.value].sort());
}

export async function buildDocument(
  ctx: ModuleContext,
  specimen: Record<string, unknown>,
): Promise<Result<SyncDocumentValue>> {
  const logs = await ctx.db.select("day_log", { id: specimen["day_log_id"] });
  if (logs.status !== "ok") throw new Error("records.db: select day_log failed");
  const log = logs.value[0];
  if (log === undefined) return missing("day_log");
  const id = String(specimen["id"]);
  const photos = await ctx.db.select("photo", { specimen_id: id });
  if (photos.status !== "ok") throw new Error("records.db: select photo failed");
  const traits = await ctx.db.select("trait_record", { specimen_id: id });
  if (traits.status !== "ok") throw new Error("records.db: select trait_record failed");
  const confs = await ctx.db.select("confirmation", { specimen_id: id });
  if (confs.status !== "ok") throw new Error("records.db: select confirmation failed");
  const cell = await docCell(ctx, specimen);
  if (isErr(cell)) return cell;
  const credits = await docCredits(ctx, confs.value, specimen);
  if (isErr(credits)) return credits;
  const shown = specimen["sensitive"] === true ? [] : photos.value;
  return ok({
    format: "herbarium-sync",
    version: 1,
    syncKey: await syncKeyOf(ctx, "specimen", specimen),
    revision: Number(specimen["revision"]),
    dayLog: {
      syncKey: await syncKeyOf(ctx, "day_log", log),
      name: str(log["name"]), placeName: str(log["place_name"]), day: str(log["day"]),
    },
    specimen: specimenPart(specimen),
    photos: photoEntries(shown),
    traits: traitEntries(traits.value),
    confirmations: confirmationEntries(confs.value),
    cell: cell.value,
    credits: credits.value,
  });
}
