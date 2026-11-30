import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { pageOf, pageWindow } from "./common.js";
import { dayLogHead } from "./head.js";
import { syncKeyOf } from "./sync-document.js";
import type { In, Out } from "./types.js";

export async function listDayLogs(
  ctx: ModuleContext,
  input: In<"list_day_logs">,
): Promise<Result<Out<"list_day_logs">>> {
  const window = pageWindow(input);
  const found = await ctx.db.select("day_log", {});
  if (found.status !== "ok") throw new Error("records.db: select day_log failed");
  const ordered = [...found.value].sort((a, b) =>
    String(a["day"]) > String(b["day"]) ? -1 : String(a["day"]) < String(b["day"]) ? 1 : byId(a, b),
  );
  const page = pageOf(ordered.slice(window.offset, window.offset + window.limit + 1), window);
  const keys: { dayLogId: string; key: string }[] = [];
  for (const row of page.items) {
    keys.push({ dayLogId: String(row["id"]), key: await syncKeyOf(ctx, "day_log", row) });
  }
  return ok({ items: page.items.map((row) => dayLogHead(row)), nextCursor: page.nextCursor, keys });
}

function byId(a: Record<string, unknown>, b: Record<string, unknown>): number {
  if (String(a["id"]) < String(b["id"])) return -1;
  return 1;
}
