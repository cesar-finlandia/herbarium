import type { ModuleContext } from "@fp/contract";
import { ok } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import { parseCell } from "./cells.js";
import type { In, Out } from "./types.js";

export async function clusterPins(
  ctx: ModuleContext,
  input: In<"cluster_pins">,
): Promise<Result<Out<"cluster_pins">>> {
  void ctx;
  const step = 1000 * 2 ** Math.max(0, 14 - input.zoom);
  const counts = new Map<string, number>();
  for (const pin of input.pins) {
    const parsed = parseCell(pin.where.cell);
    if (parsed === null) continue;
    const latE5 = (parsed.i + 0.5) * parsed.step;
    const lonE5 = (parsed.j + 0.5) * parsed.step;
    const cell = `g${step}:${Math.floor(latE5 / step)}:${Math.floor(lonE5 / step)}`;
    counts.set(cell, (counts.get(cell) ?? 0) + 1);
  }
  const cells = [...counts.entries()]
    .filter(([, count]) => count >= 2)
    .map(([cell]) => cell)
    .sort()
    .slice(0, 50);
  return ok({ clusters: cells.length, cells });
}
