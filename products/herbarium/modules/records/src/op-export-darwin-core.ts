import { isErr, ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { contract as placesContract } from "../../places/contract/index.js";
import { missing } from "./common.js";
import { DARWIN_COLUMNS, darwinCell, darwinCsv, darwinRow } from "./op-export-darwin-core-steps.js";
import type { In, Out } from "./types.js";

const EMPTY = { lat: "", lon: "", unc: "" };

type Coords = { lat: string; lon: string; unc: string };

function storedCoords(specimen: Record<string, unknown>): Coords {
  const stored = String(specimen["cell"] ?? "");
  if (stored === "") return EMPTY;
  return darwinCell(stored) ?? EMPTY;
}

async function rowCoords(
  ctx: ModuleContext,
  specimen: Record<string, unknown>,
  keep: boolean,
): Promise<Result<Coords>> {
  if (!keep || specimen["sensitive"] === true) return ok(EMPTY);
  const coarse = ctx.client(placesContract);
  const cell = await coarse.coarse_point({ specimenId: String(specimen["id"]) });
  if (cell.status === "error") {
    if (cell.error.code === "places.not_found") return ok(storedCoords(specimen));
    return cell;
  }
  return ok(darwinCell(cell.value.cell) ?? EMPTY);
}

export async function exportDarwinCore(
  ctx: ModuleContext,
  input: In<"export_darwin_core">,
): Promise<Result<Out<"export_darwin_core">>> {
  const logs = await ctx.db.select("day_log", { id: input.dayLogId });
  if (logs.status !== "ok") throw new Error("records.db: select failed");
  const log = logs.value[0];
  if (log === undefined) return missing("day_log");
  const specs = await ctx.db.select("specimen", { day_log_id: input.dayLogId });
  if (specs.status !== "ok") throw new Error("records.db: select failed");
  const rows: string[][] = [];
  for (const specimen of specs.value) {
    if (specimen["state"] !== "confirmed") continue;
    const coords = await rowCoords(ctx, specimen, input.keepCoordinates);
    if (isErr(coords)) return coords;
    rows.push(darwinRow(specimen, String(log["day"]), coords.value));
  }
  const emptyFields = DARWIN_COLUMNS.filter((_, index) => rows.every((row) => row[index] === ""));
  const bytes = new TextEncoder().encode(darwinCsv(rows));
  const put = await ctx.files.put(`exports/${input.dayLogId}-${input.opId}.csv`, bytes, {
    contentType: "text/csv",
    retentionClass: "until_deletion",
  });
  if (put.status === "error") return put;
  return ok({ fileRef: put.value.artifactId, bytes: bytes.length, emptyFields });
}
