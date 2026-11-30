import type { z } from "zod";
import { Milestone } from "../../vocab/contract/index.js";

type Stone = z.infer<typeof Milestone>;
type Row = Record<string, unknown>;

function rowAt(row: Row, confirmAt: Map<string, string>): string {
  return confirmAt.get(String(row["id"])) ?? String(row["created_at"]);
}

function earliestFamily(
  target: string,
  confirmed: Row[],
  confirmAt: Map<string, string>,
): Stone | undefined {
  let best: Row | undefined;
  let bestAt = "";
  for (const row of confirmed) {
    if (String(row["family"]).toLowerCase() !== target.toLowerCase()) continue;
    const at = rowAt(row, confirmAt);
    if (best === undefined || at < bestAt) {
      best = row;
      bestAt = at;
    }
  }
  if (best === undefined) return undefined;
  const family = String(best["family"]);
  return { kind: "family_target_met", at: bestAt, text: `Target family met: ${family}` };
}

function tenthDistinctAt(
  rows: Row[],
  confirmAt: Map<string, string>,
): string | undefined {
  const ordered = rows
    .filter((row) => row["state"] === "confirmed")
    .sort((a, b) => (rowAt(a, confirmAt) < rowAt(b, confirmAt) ? -1 : 1));
  const seen = new Set<string>();
  for (const row of ordered) {
    seen.add(String(row["name"]));
    if (seen.size === 10) return rowAt(row, confirmAt);
  }
  return undefined;
}

export function confirmationTimes(rows: Row[], ids: Set<string>): Map<string, string> {
  const times = new Map<string, string>();
  for (const row of rows) {
    const id = String(row["specimen_id"]);
    if (!ids.has(id)) continue;
    const at = String(row["at"]);
    const known = times.get(id);
    if (known === undefined || at < known) times.set(id, at);
  }
  return times;
}

export function firstRecord(specimens: Row[]): Stone | undefined {
  let first: Row | undefined;
  for (const row of specimens) {
    if (first === undefined || String(row["created_at"]) < String(first["created_at"])) first = row;
  }
  if (first === undefined) return undefined;
  return { kind: "first_record", at: String(first["created_at"]), text: "Your first record" };
}

export function firstTieResolved(
  specimens: Row[],
  confirmAt: Map<string, string>,
): Stone | undefined {
  let best = "";
  for (const row of specimens) {
    if (row["tie_resolved"] !== true || String(row["tie_lane"]) !== "on_device") continue;
    const at = rowAt(row, confirmAt);
    if (best === "" || at < best) best = at;
  }
  if (best === "") return undefined;
  const text = "Your first tie resolved on the device";
  return { kind: "first_tie_resolved_offline", at: best, text };
}

export function familyTargetsMet(
  targets: string[],
  specimens: Row[],
  confirmAt: Map<string, string>,
): Stone[] {
  const confirmed = specimens.filter((row) => row["state"] === "confirmed");
  const out: Stone[] = [];
  for (const target of targets) {
    const match = earliestFamily(target, confirmed, confirmAt);
    if (match !== undefined) out.push(match);
  }
  return out;
}

export function tenSpeciesInDay(
  dayLogs: string[],
  specimens: Row[],
  confirmAt: Map<string, string>,
): Stone[] {
  const out: Stone[] = [];
  for (const id of dayLogs) {
    const at = tenthDistinctAt(
      specimens.filter((row) => String(row["day_log_id"]) === id),
      confirmAt,
    );
    if (at === undefined) continue;
    out.push({ kind: "ten_species_in_a_day", at, text: "Ten species in one day" });
  }
  return out;
}
