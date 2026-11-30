import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { pageOf, pageWindow } from "./common.js";
import { specimenHead } from "./head.js";
import type { In, Out } from "./types.js";

export async function listRecords(
  ctx: ModuleContext,
  input: In<"list_records">,
): Promise<Result<Out<"list_records">>> {
  const found = await ctx.db.select("specimen", {});
  if (found.status !== "ok") throw new Error("records.db: select failed");
  const window = pageWindow(input);
  const ordered = found.value
    .filter((row) => input.dayLogId === undefined || String(row["day_log_id"]) === input.dayLogId)
    .filter((row) => input.state === undefined || String(row["state"]) === input.state)
    .sort((a, b) => {
      if (String(a["created_at"]) !== String(b["created_at"])) {
        return String(a["created_at"]) > String(b["created_at"]) ? -1 : 1;
      }
      if (String(a["id"]) === String(b["id"])) return 0;
      return String(a["id"]) < String(b["id"]) ? -1 : 1;
    });
  const items = ordered
    .slice(window.offset, window.offset + window.limit + 1)
    .map((row) => specimenHead(row));
  return ok(pageOf(items, window));
}
