import type { ModuleContext } from "@fp/contract";
import { ok } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import { parseCell } from "./cells.js";
import { missing } from "./common.js";
import type { In, Out } from "./types.js";

export async function areaPackPlan(
  ctx: ModuleContext,
  input: In<"area_pack_plan">,
): Promise<Result<Out<"area_pack_plan">>> {
  const found = await ctx.db.select("pin", { day_log_id: input.dayLogId });
  if (found.status !== "ok") throw new Error("places.db: select pin failed");
  const cells = found.value.flatMap((row) => {
    const parsed = parseCell(String(row["cell"]));
    return parsed === null ? [] : [parsed];
  });
  if (cells.length === 0) return missing("pin");
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const cell of cells) {
    minLat = Math.min(minLat, cell.i * cell.step);
    maxLat = Math.max(maxLat, (cell.i + 1) * cell.step);
    minLon = Math.min(minLon, cell.j * cell.step);
    maxLon = Math.max(maxLon, (cell.j + 1) * cell.step);
  }
  const rows = Math.ceil((maxLat - minLat + 4000) / 2197);
  const columns = Math.ceil((maxLon - minLon + 4000) / 2197);
  const tiles = rows * columns;
  return ok({ tiles, bytes: tiles * 20000 });
}
