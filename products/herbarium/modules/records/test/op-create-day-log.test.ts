import { describe, expect, it } from "vitest";
import { createDayLog } from "../src/op-create-day-log.js";
import type { In } from "../src/types.js";
import { moduleContext } from "./support/context.js";

function dayLogInput(over: Partial<In<"create_day_log">> = {}): In<"create_day_log"> {
  return { opId: "op-1", name: "Morning walk", placeName: "Pirkkala", day: "2026-11-24T09:00:00.000Z", ...over };
}

describe("createDayLog", () => {
  it("a day-log is created with zero specimens", async () => {
    const result = await createDayLog(moduleContext("records"), dayLogInput());
    expect(result).toEqual({ status: "ok", value: { dayLog: { id: expect.any(String), label: { name: "Morning walk", placeName: "Pirkkala" }, when: { day: "2026-11-24T09:00:00.000Z", specimenCount: 0 } } } });
  });

  it("an empty name is refused", async () => {
    const ctx = moduleContext("records");
    const result = await createDayLog(ctx, dayLogInput({ name: "  " }));
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("records.rejected");
    const rows = await ctx.db.select("day_log", {});
    if (rows.status === "ok") expect(rows.value).toEqual([]);
  });

  it("the same operation id returns the same day-log and writes one row", async () => {
    const ctx = moduleContext("records");
    const first = await createDayLog(ctx, dayLogInput());
    const second = await createDayLog(ctx, dayLogInput());
    expect(second).toEqual(first);
    const rows = await ctx.db.select("day_log", {});
    if (rows.status === "ok") expect(rows.value).toHaveLength(1);
  });
});
