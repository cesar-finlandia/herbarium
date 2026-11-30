import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";
import { pageOf, pageWindow } from "./common.js";
import { taxonHead } from "./taxon-head.js";

export async function browseTree(
  ctx: ModuleContext,
  input: In<"browse_tree">,
): Promise<Result<Out<"browse_tree">>> {
  const pack = input.packId === undefined ? {} : { pack_id: input.packId };
  const where: Record<string, unknown> =
    input.parentId === undefined ? { rank: "family", ...pack } : { parent_id: input.parentId };
  const taxa = await ctx.db.select("taxon", where);
  if (taxa.status !== "ok") throw new Error("keys.db: select taxon failed");
  const photos = await ctx.db.select("reference_photo", {});
  if (photos.status !== "ok") throw new Error("keys.db: select reference_photo failed");
  const counts = new Map<string, number>();
  for (const photo of photos.value) {
    const taxon = String(photo["taxon_id"]);
    counts.set(taxon, (counts.get(taxon) ?? 0) + 1);
  }
  const byName = (a: Record<string, unknown>, b: Record<string, unknown>): number =>
    String(a["name"]) < String(b["name"]) ? -1 : String(a["name"]) > String(b["name"]) ? 1 : 0;
  const ordered = [...taxa.value].sort(byName);
  const window = pageWindow(input);
  const page = ordered.slice(window.offset, window.offset + window.limit + 1);
  const heads = page.map((row) => taxonHead(row, counts));
  return ok(pageOf(heads, window));
}
