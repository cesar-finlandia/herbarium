import type { Out } from "./types.js";

export function runHead(row: Record<string, unknown>): Out<"finish_run">["run"] {
  return {
    id: String(row["id"]),
    run: {
      startedAt: String(row["started_at"]),
      lane: row["first_lane"] === "in_cloud" ? "in_cloud" : "on_device",
      outcome: row["finished"] === true ? String(row["outcome"]) : "open",
    },
    tally: { calls: Number(row["calls"]), costMicros: Number(row["cost_micros"]) },
  };
}
