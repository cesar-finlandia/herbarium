import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";
import { pageOf, pageWindow } from "./common.js";

export async function listPacks(
  ctx: ModuleContext,
  input: In<"list_packs">,
): Promise<Result<Out<"list_packs">>> {
  const window = pageWindow(input);
  const found = await ctx.db.select("key_pack", {});
  if (found.status !== "ok") throw new Error("keys.db: select key_pack failed");
  const byTitle = (a: Record<string, unknown>, b: Record<string, unknown>): number =>
    String(a["title"]) < String(b["title"]) ? -1 : String(a["title"]) > String(b["title"]) ? 1 : 0;
  const ordered = [...found.value].sort(byTitle);
  const page = ordered.slice(window.offset, window.offset + window.limit + 1);
  const items = page.map((row) => ({
    id: String(row["id"]),
    about: {
      title: String(row["title"]),
      region: String(row["region"]),
      credit: {
        licence: String(row["licence"]),
        attribution: String(row["attribution"]),
      },
    },
    files: {
      sizeBytes: Number(row["bytes"]),
      photos: Number(row["photos"]),
      updatedAt: String(row["updated_at"]),
    },
  }));
  return ok(pageOf(items, window));
}
