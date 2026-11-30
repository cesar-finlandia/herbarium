import type { ModuleContext } from "@fp/contract";
import { cellOf, parseCell, wideStep } from "./cells.js";
import type { In } from "./types.js";

export function refusalForPoint(
  latE5: number | undefined,
  lonE5: number | undefined,
): string | null {
  if (latE5 !== undefined && latE5 > 18000000) return "point range";
  if (lonE5 !== undefined && lonE5 > 36000000) return "point range";
  if ((latE5 === undefined) !== (lonE5 === undefined)) return "point pair";
  return null;
}

export function cellForPoint(
  latE5: number,
  lonE5: number,
  sensitive: boolean,
  config: Readonly<Record<string, unknown>>,
): { cell: string; coarse: boolean } {
  const step = sensitive ? wideStep(config) : 1000;
  return { cell: cellOf(latE5, lonE5, step), coarse: sensitive };
}

export function cellForKept(
  pin: Record<string, unknown>,
  sensitive: boolean,
  config: Readonly<Record<string, unknown>>,
): { cell: string; coarse: boolean } {
  const parsed = parseCell(String(pin["cell"]));
  if (!sensitive || Boolean(pin["coarse"]) || parsed === null) {
    return { cell: String(pin["cell"]), coarse: Boolean(pin["coarse"]) };
  }
  const wide = wideStep(config);
  const atLat = (parsed.i + 0.5) * parsed.step;
  const atLon = (parsed.j + 0.5) * parsed.step;
  return { cell: cellOf(atLat, atLon, wide), coarse: true };
}

export function pinRow(
  input: In<"place_specimen">,
  pin: Record<string, unknown> | undefined,
  cell: string,
  coarse: boolean,
): Record<string, unknown> {
  return {
    specimen_id: input.specimenId,
    day_log_id: input.dayLogId ?? String(pin?.["day_log_id"] ?? ""),
    state: input.state ?? String(pin?.["state"] ?? "draft"),
    sensitive: input.sensitive,
    cell,
    coarse,
    op_id: input.opId,
  };
}

export async function storePinRow(
  ctx: ModuleContext,
  pin: Record<string, unknown> | undefined,
  row: Record<string, unknown>,
): Promise<void> {
  const written =
    pin === undefined
      ? await ctx.db.insert("pin", row)
      : await ctx.db.update("pin", { specimen_id: row["specimen_id"] }, row);
  if (written.status !== "ok") throw new Error("places.db: write pin failed");
}
