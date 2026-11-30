import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { areaPackPlan } from "../src/op-area-pack-plan.js";
import { moduleContext } from "./support/context.js";

async function seedPin(
  ctx: ModuleContext,
  specimenId: string,
  cell: string,
  dayLogId = "day-1",
): Promise<void> {
  const made = await ctx.db.insert("pin", {
    specimen_id: specimenId,
    day_log_id: dayLogId,
    state: "draft",
    sensitive: false,
    cell,
    coarse: false,
    op_id: `op-${specimenId}`,
  });
  if (made.status !== "ok") throw new Error("seed pin failed");
}

describe("areaPackPlan", () => {
  it("one pin plans a small block of tiles", async () => {
    const ctx = moduleContext("places");
    await seedPin(ctx, "id-1", "g1000:4500:2300");
    const result = await areaPackPlan(ctx, { dayLogId: "day-1" });
    expect(result).toEqual({
      status: "ok",
      value: { tiles: 9, bytes: 180000 },
    });
  });

  it("two distant pins plan more tiles", async () => {
    const ctx = moduleContext("places");
    await seedPin(ctx, "id-1", "g1000:0:0");
    await seedPin(ctx, "id-2", "g1000:100:100");
    const result = await areaPackPlan(ctx, { dayLogId: "day-1" });
    expect(result).toEqual({
      status: "ok",
      value: { tiles: 2304, bytes: 46080000 },
    });
  });

  it("the bytes are 20000 per tile", async () => {
    const ctx = moduleContext("places");
    await seedPin(ctx, "id-1", "g1000:0:0");
    await seedPin(ctx, "id-2", "g1000:100:100");
    const result = await areaPackPlan(ctx, { dayLogId: "day-1" });
    if (result.status === "error") throw new Error("expected ok");
    expect(result.value.bytes).toBe(result.value.tiles * 20000);
  });

  it("a day-log with no pins is not_found", async () => {
    const result = await areaPackPlan(moduleContext("places"), {
      dayLogId: "day-1",
    });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("places.not_found");
  });
});
