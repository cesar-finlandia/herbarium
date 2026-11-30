import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { pinsForView } from "../src/op-pins-for-view.js";
import { moduleContext } from "./support/context.js";

async function seedPin(
  ctx: ModuleContext,
  patch: Record<string, unknown> = {},
): Promise<void> {
  const made = await ctx.db.insert("pin", {
    specimen_id: "id-1",
    day_log_id: "day-1",
    state: "draft",
    sensitive: false,
    cell: "g1000:4500:2300",
    coarse: false,
    op_id: `op-${String(patch["specimen_id"] ?? "seed")}`,
    ...patch,
  });
  if (made.status !== "ok") throw new Error("seed pin failed");
}

describe("pinsForView", () => {
  it("pins are filtered by day-log", async () => {
    const ctx = moduleContext("places");
    await seedPin(ctx, { specimen_id: "id-1", day_log_id: "day-1" });
    await seedPin(ctx, { specimen_id: "id-2", day_log_id: "day-1" });
    await seedPin(ctx, { specimen_id: "id-3", day_log_id: "day-2" });
    const result = await pinsForView(ctx, { dayLogId: "day-1" });
    expect(result).toEqual({
      status: "ok",
      value: {
        pins: [
          {
            specimenId: "id-1",
            where: { cell: "g1000:4500:2300", coarse: false },
            state: "draft",
          },
          {
            specimenId: "id-2",
            where: { cell: "g1000:4500:2300", coarse: false },
            state: "draft",
          },
        ],
        withheld: 0,
      },
    });
  });

  it("pins are filtered by state", async () => {
    const ctx = moduleContext("places");
    await seedPin(ctx, { specimen_id: "id-1", state: "draft" });
    await seedPin(ctx, { specimen_id: "id-2", state: "confirmed" });
    const result = await pinsForView(ctx, { state: "confirmed" });
    if (result.status === "error") throw new Error("expected ok");
    expect(result.value.pins.map((pin) => pin.specimenId)).toEqual(["id-2"]);
    expect(result.value.withheld).toBe(0);
  });

  it("sensitive pins are drawn at their wide cell and counted as withheld", async () => {
    const ctx = moduleContext("places");
    await seedPin(ctx, { specimen_id: "id-1" });
    await seedPin(ctx, {
      specimen_id: "id-2",
      sensitive: true,
      cell: "g9009:500:255",
      coarse: true,
    });
    const result = await pinsForView(ctx, {});
    expect(result).toEqual({
      status: "ok",
      value: {
        pins: [
          {
            specimenId: "id-1",
            where: { cell: "g1000:4500:2300", coarse: false },
            state: "draft",
          },
          {
            specimenId: "id-2",
            where: { cell: "g9009:500:255", coarse: true },
            state: "draft",
          },
        ],
        withheld: 1,
      },
    });
  });

  it("more than 50 pins return the first 50 by specimen id", async () => {
    const ctx = moduleContext("places");
    for (let n = 0; n < 55; n += 1) {
      const id = `s-${String(n).padStart(2, "0")}`;
      await seedPin(ctx, { specimen_id: id });
    }
    const result = await pinsForView(ctx, {});
    if (result.status === "error") throw new Error("expected ok");
    expect(result.value.pins).toHaveLength(50);
    expect(result.value.pins[0]?.specimenId).toBe("s-00");
    expect(result.value.pins[49]?.specimenId).toBe("s-49");
    expect(result.value.withheld).toBe(0);
  });

  it("an empty account returns no pins and 0 withheld", async () => {
    const result = await pinsForView(moduleContext("places"), {});
    expect(result).toEqual({ status: "ok", value: { pins: [], withheld: 0 } });
  });
});
