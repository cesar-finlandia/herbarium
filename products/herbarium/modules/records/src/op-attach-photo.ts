import { isErr, ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { contract as placesContract } from "../../places/contract/index.js";
import { missing, refuse } from "./common.js";
import type { In, Out } from "./types.js";

export async function attachPhoto(
  ctx: ModuleContext,
  input: In<"attach_photo">,
): Promise<Result<Out<"attach_photo">>> {
  const replayed = await ctx.db.select("photo", { op_id: input.opId });
  if (replayed.status !== "ok") throw new Error("records.db: select photo failed");
  const replay = replayed.value[0];
  if (replay !== undefined) return ok(await replayAnswer(ctx, replay));
  const found = await ctx.db.select("specimen", { id: input.specimenId });
  if (found.status !== "ok") throw new Error("records.db: select specimen failed");
  const specimen = found.value[0];
  if (specimen === undefined) return missing("specimen");
  if (Number(specimen["photo_count"]) >= 6) return refuse("at most 6 photographs");
  const rules = await ctx.client(placesContract).strip_exif_rules({ photoRef: input.photo.ref });
  if (isErr(rules)) return rules;
  const made = await ctx.db.insert("photo", {
    specimen_id: input.specimenId,
    ref: input.photo.ref,
    organ: input.photo.organ,
    width: input.photo.size.width,
    height: input.photo.size.height,
    stripped_count: rules.value.fields.length,
    op_id: input.opId,
  });
  if (made.status !== "ok") throw new Error("records.db: insert photo failed");
  const count = Number(specimen["photo_count"]) + 1;
  const revision = Number(specimen["revision"]) + 1;
  await ctx.db.update("specimen", { id: input.specimenId }, { photo_count: count, revision });
  return ok({ photoId: made.value.id, photoCount: count });
}

async function replayAnswer(
  ctx: ModuleContext,
  replay: Record<string, unknown>,
): Promise<Out<"attach_photo">> {
  const owners = await ctx.db.select("specimen", { id: String(replay["specimen_id"]) });
  if (owners.status !== "ok") throw new Error("records.db: select specimen failed");
  return { photoId: String(replay["id"]), photoCount: Number(owners.value[0]?.["photo_count"]) };
}
