import { describe, expect, it } from "vitest";
import { createDayLog } from "../src/op-create-day-log.js";
import { setOutingSheet } from "../src/op-set-outing-sheet.js";
import type { In } from "../src/types.js";
import { moduleContext } from "./support/context.js";

type Ctx = ReturnType<typeof moduleContext>;

async function dayLogId(ctx: Ctx): Promise<string> {
  const log = await createDayLog(ctx, { opId: "op-day", name: "Walk", day: "2026-11-24T09:00:00.000Z" });
  if (log.status !== "ok") throw new Error("expected the day-log to be created");
  return log.value.dayLog.id;
}

function sheet(over: Partial<In<"set_outing_sheet">> = {}): In<"set_outing_sheet"> {
  return { opId: "op-sheet", dayLogId: "id-1", targets: ["Oak"], ...over };
}

async function stored(ctx: Ctx, id: string): Promise<string[]> {
  const rows = await ctx.db.select("outing_target", { day_log_id: id });
  if (rows.status !== "ok") throw new Error("expected the targets to be readable");
  return rows.value.map((row) => String(row["target"]));
}

describe("setOutingSheet", () => {
  it("targets replace the earlier sheet", async () => {
    const ctx = moduleContext("records");
    const id = await dayLogId(ctx);
    const first = await setOutingSheet(ctx, sheet({ dayLogId: id, targets: ["Oak", "Pine"] }));
    expect(first).toEqual({ status: "ok", value: { targets: 2 } });
    const second = await setOutingSheet(ctx, sheet({ opId: "op-resheet", dayLogId: id, targets: ["Birch"] }));
    expect(second).toEqual({ status: "ok", value: { targets: 1 } });
    expect(await stored(ctx, id)).toEqual(["Birch"]);
  });

  it("duplicates and blanks are dropped", async () => {
    const ctx = moduleContext("records");
    const id = await dayLogId(ctx);
    const result = await setOutingSheet(
      ctx,
      sheet({ dayLogId: id, targets: [" Oak ", "oak", "  ", "OAK", "Pine"] }),
    );
    expect(result).toEqual({ status: "ok", value: { targets: 2 } });
    expect(await stored(ctx, id)).toEqual(["Oak", "Pine"]);
  });

  it("an unknown day-log is not_found", async () => {
    const result = await setOutingSheet(moduleContext("records"), sheet({ dayLogId: "no-such" }));
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("records.not_found");
  });
});
