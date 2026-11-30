import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";
import { pageOf, pageWindow } from "./common.js";
import { sharedHead, visibleRows } from "./shared-head.js";

export async function listShared(
  ctx: ModuleContext,
  input: In<"list_shared">,
): Promise<Result<Out<"list_shared">>> {
  const rows = await visibleRows(ctx);
  const window = pageWindow({ cursor: input.cursor, limit: input.limit });
  const page = pageOf(rows.slice(window.offset, window.offset + window.limit + 1), window);
  const items = [];
  for (const row of page.items) items.push(await sharedHead(ctx, row));
  return ok({ items, nextCursor: page.nextCursor });
}
