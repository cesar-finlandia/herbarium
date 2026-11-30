import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";
import { missing } from "./common.js";

export async function referencePhotos(
  ctx: ModuleContext,
  input: In<"reference_photos">,
): Promise<Result<Out<"reference_photos">>> {
  const found = await ctx.db.select("taxon", { id: input.taxonId });
  if (found.status !== "ok") throw new Error("keys.db: select taxon failed");
  const row = found.value[0];
  if (row === undefined) return missing("taxon");
  const photos = await ctx.db.select("reference_photo", { taxon_id: row["id"] });
  if (photos.status !== "ok") throw new Error("keys.db: select photo failed");
  const ordered = [...photos.value].sort((a, b) =>
    String(a["id"]) < String(b["id"]) ? -1 : String(a["id"]) > String(b["id"]) ? 1 : 0,
  );
  return ok({
    photos: ordered.slice(0, input.limit ?? 8).map((photo) => ({
      url: String(photo["url"]),
      size: { width: Number(photo["width"]), height: Number(photo["height"]) },
      credit: { licence: String(photo["licence"]), attribution: String(photo["credit"]) },
    })),
  });
}
