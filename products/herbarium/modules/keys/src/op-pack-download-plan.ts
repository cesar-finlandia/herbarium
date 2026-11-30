import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";
import { missing } from "./common.js";

export async function packDownloadPlan(
  ctx: ModuleContext,
  input: In<"pack_download_plan">,
): Promise<Result<Out<"pack_download_plan">>> {
  const pack = await ctx.db.select("key_pack", { id: input.packId });
  if (pack.status !== "ok") throw new Error("keys.db: select key_pack failed");
  const row = pack.value[0];
  if (row === undefined) return missing("pack");
  const taxa = await ctx.db.select("taxon", { pack_id: row["id"] });
  if (taxa.status !== "ok") throw new Error("keys.db: select taxon failed");
  const ids = new Set(taxa.value.map((entry) => String(entry["id"])));
  const photos = await ctx.db.select("reference_photo", {});
  if (photos.status !== "ok") throw new Error("keys.db: select reference_photo failed");
  const owned = photos.value.filter((photo) => ids.has(String(photo["taxon_id"])));
  const count = owned.length;
  return ok({
    packId: String(row["id"]),
    files: 1 + count,
    bytes: Number(row["bytes"]),
    photos: count,
  });
}
