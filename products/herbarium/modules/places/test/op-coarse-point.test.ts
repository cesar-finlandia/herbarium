import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { coarsePoint } from "../src/op-coarse-point.js";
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
    op_id: "op-seed",
    ...patch,
  });
  if (made.status !== "ok") throw new Error("seed pin failed");
}

describe("coarsePoint", () => {
  it("a true pin returns its cell and coarse false", async () => {
    const ctx = moduleContext("places");
    await seedPin(ctx);
    const result = await coarsePoint(ctx, { specimenId: "id-1" });
    expect(result).toEqual({
      status: "ok",
      value: { cell: "g1000:4500:2300", coarse: false },
    });
  });

  it("a sensitive pin returns its wide cell and coarse true", async () => {
    const ctx = moduleContext("places");
    await seedPin(ctx, {
      sensitive: true,
      cell: "g9009:500:255",
      coarse: true,
    });
    const result = await coarsePoint(ctx, { specimenId: "id-1" });
    expect(result).toEqual({
      status: "ok",
      value: { cell: "g9009:500:255", coarse: true },
    });
  });

  it("an unknown specimen is not_found", async () => {
    const result = await coarsePoint(moduleContext("places"), {
      specimenId: "id-1",
    });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("places.not_found");
  });
});
