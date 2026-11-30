import { isErr, ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";
import { inserted, nowIso, refuse, selected } from "./common.js";
import { accountOwner, callerEmail } from "./access.js";
import { caller } from "./who.js";
import { decodePhoto, dropPhotos, storePhotos } from "./shared-photos.js";

type Photos = In<"publish_record">["photos"];

function photoCount(photosJson: unknown): number {
  if (typeof photosJson !== "string") return 0;
  try {
    const parsed: unknown = JSON.parse(photosJson);
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch {
    return 0;
  }
}

async function updated(
  ctx: ModuleContext,
  entity: string,
  where: Record<string, unknown>,
  patch: Record<string, unknown>,
): Promise<void> {
  const done = await ctx.db.update(entity, where, patch);
  if (done.status !== "ok") throw new Error(`circle.db: update ${entity} failed`);
}

function checkPhotos(input: In<"publish_record">): Result<Photos> {
  if (input.record.status.flags.sensitive) return ok([]);
  for (const photo of input.photos) {
    if (decodePhoto(photo.data) === null) return refuse("photo");
  }
  return ok(input.photos);
}

function resolveLicence(
  input: In<"publish_record">,
  existing: Record<string, unknown> | undefined,
): string {
  const trimmed = (input.licence ?? "").trim();
  if (trimmed !== "") return trimmed;
  const kept = existing === undefined ? "" : String(existing["licence"] ?? "");
  if (kept === "") return "All rights reserved";
  return kept;
}

type RowExtra = {
  me: { id: string; name: string };
  revision: number;
  photosJson: string;
  licence: string;
};

function buildRow(input: In<"publish_record">, extra: RowExtra): Record<string, unknown> {
  const identity = input.record.status.identity;
  const flags = input.record.status.flags;
  return {
    day_log_key: input.dayLog.key,
    day_log_name: input.dayLog.label.name,
    place_name: input.dayLog.label.placeName ?? "",
    day: input.dayLog.day,
    record_key: input.record.key,
    revision: extra.revision,
    name: identity.name ?? "",
    rank: identity.rank ?? "",
    state: flags.state,
    lane: flags.lane ?? "",
    sensitive: flags.sensitive,
    traits_json: JSON.stringify(input.traits),
    photos_json: extra.photosJson,
    licence: extra.licence,
    owner_name: extra.me.name,
    op_id: input.opId,
  };
}

async function ensureOwnerRow(
  ctx: ModuleContext,
  dayLogKey: string,
  me: { id: string; name: string },
  opId: string,
): Promise<void> {
  // The server circle_member table carries day_log_id (like every other
  // circle_member read and the insert below): selecting day_log_key throws
  // there (E2E-43 F-43-65).
  const owners = await selected(ctx, "circle_member", { day_log_id: dayLogKey, role: "owner" });
  if (owners[0] !== undefined) return;
  await inserted(ctx, "circle_member", {
    day_log_id: dayLogKey,
    principal_id: me.id,
    display_name: me.name,
    role: "owner",
    since: nowIso(),
    op_id: opId,
    email: callerEmail(ctx),
  });
}

async function replaceStored(
  ctx: ModuleContext,
  existing: Record<string, unknown> | undefined,
  job: { prefix: string; photos: Photos; credit: { licence: string; attribution: string } },
): Promise<Result<{ photosJson: string; count: number }>> {
  if (existing !== undefined && photoCount(existing["photos_json"]) > 0) {
    const dropped = await dropPhotos(ctx, String(existing["photos_json"]));
    if (isErr(dropped)) return dropped;
    const key = { record_key: String(existing["record_key"]) };
    await updated(ctx, "shared_record", key, { photos_json: "[]" });
  }
  const stored = await storePhotos(ctx, job.prefix, job.photos, job.credit);
  if (isErr(stored)) return stored;
  return ok({ photosJson: JSON.stringify(stored.value), count: stored.value.length });
}

export async function publishRecord(
  ctx: ModuleContext,
  input: In<"publish_record">,
): Promise<Result<Out<"publish_record">>> {
  const me = caller(ctx);
  if (me === null) return refuse("no principal");
  if (!accountOwner(ctx)) return refuse("owner only");
  const key = { record_key: input.record.key };
  const existing = (await selected(ctx, "shared_record", key))[0];
  if (existing !== undefined && existing["op_id"] === input.opId) {
    const revision = Number(existing["revision"]);
    return ok({ revision, photos: photoCount(existing["photos_json"]) });
  }
  const checked = checkPhotos(input);
  if (isErr(checked)) return checked;
  await ensureOwnerRow(ctx, input.dayLog.key, me, input.opId);
  const revision = Number(existing?.["revision"] ?? 0) + 1;
  const licence = resolveLicence(input, existing);
  const prefix = `shared/${input.record.key}/${String(revision)}`;
  const replaced = await replaceStored(ctx, existing, {
    prefix,
    photos: checked.value,
    credit: { licence, attribution: me.name },
  });
  if (isErr(replaced)) return replaced;
  const row = buildRow(input, { me, revision, photosJson: replaced.value.photosJson, licence });
  if (existing === undefined) {
    await inserted(ctx, "shared_record", row);
  } else {
    await updated(ctx, "shared_record", key, row);
  }
  return ok({ revision, photos: replaced.value.count });
}
