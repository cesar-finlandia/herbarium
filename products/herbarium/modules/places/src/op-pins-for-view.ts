import type { ModuleContext } from "@fp/contract";
import { ok } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";

type PinState = Out<"pins_for_view">["pins"][number]["state"];

export async function pinsForView(
  ctx: ModuleContext,
  input: In<"pins_for_view">,
): Promise<Result<Out<"pins_for_view">>> {
  const where: Record<string, unknown> = {};
  if (input.dayLogId !== undefined) where["day_log_id"] = input.dayLogId;
  if (input.state !== undefined) where["state"] = input.state;
  const found = await ctx.db.select("pin", where);
  if (found.status !== "ok") throw new Error("places.db: select pin failed");
  const rows = [...found.value].sort((a, b) =>
    String(a["specimen_id"]) < String(b["specimen_id"]) ? -1 : 1,
  );
  const kept = rows.slice(0, 50);
  return ok({
    pins: kept.map((row) => ({
      specimenId: String(row["specimen_id"]),
      where: { cell: String(row["cell"]), coarse: Boolean(row["coarse"]) },
      state: row["state"] as PinState,
    })),
    withheld: kept.filter((row) => Boolean(row["sensitive"])).length,
  });
}
