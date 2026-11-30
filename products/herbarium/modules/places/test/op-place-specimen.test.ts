import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { placeSpecimen } from "../src/op-place-specimen.js";
import { moduleContext } from "./support/context.js";

function placed(over: Record<string, unknown> = {}): {
  opId: string;
  specimenId: string;
  sensitive: boolean;
  latE5?: number;
  lonE5?: number;
  dayLogId?: string;
  state?: "draft" | "tied" | "awaiting" | "confirmed" | "rejected";
} {
  return {
    opId: "op-1",
    specimenId: "id-1",
    sensitive: false,
    latE5: 4500000,
    lonE5: 2300000,
    ...over,
  } as {
    opId: string;
    specimenId: string;
    sensitive: boolean;
    latE5?: number;
    lonE5?: number;
    dayLogId?: string;
    state?: "draft" | "tied" | "awaiting" | "confirmed" | "rejected";
  };
}

async function pinOf(ctx: ModuleContext, specimenId: string): Promise<Record<string, unknown>> {
  const found = await ctx.db.select("pin", { specimen_id: specimenId });
  if (found.status !== "ok" || found.value[0] === undefined) {
    throw new Error("expected a pin");
  }
  return found.value[0];
}

describe("placeSpecimen", () => {
  it("a point makes a true cell of step 1000", async () => {
    const result = await placeSpecimen(moduleContext("places"), placed());
    expect(result).toEqual({
      status: "ok",
      value: { cell: "g1000:4500:2300", coarse: false },
    });
  });

  it("a sensitive point makes a wide cell and coarse true", async () => {
    const result = await placeSpecimen(
      moduleContext("places"),
      placed({ sensitive: true }),
    );
    expect(result).toEqual({
      status: "ok",
      value: { cell: "g9009:499:255", coarse: true },
    });
  });

  it("the same operation id returns the same cell and writes nothing", async () => {
    const ctx = moduleContext("places");
    const first = await placeSpecimen(ctx, placed());
    const second = await placeSpecimen(
      ctx,
      placed({ latE5: 1000000, lonE5: 1000000 }),
    );
    expect(second).toEqual(first);
    const rows = await ctx.db.select("pin", {});
    if (rows.status === "ok") expect(rows.value).toHaveLength(1);
  });

  it("a call without a point updates the state of the existing pin", async () => {
    const ctx = moduleContext("places");
    await placeSpecimen(ctx, placed({ dayLogId: "day-1", state: "draft" }));
    const result = await placeSpecimen(
      ctx,
      placed({
        opId: "op-2",
        sensitive: false,
        state: "confirmed",
        latE5: undefined,
        lonE5: undefined,
      }),
    );
    expect(result).toEqual({
      status: "ok",
      value: { cell: "g1000:4500:2300", coarse: false },
    });
    const pin = await pinOf(ctx, "id-1");
    expect(pin["state"]).toBe("confirmed");
    expect(pin["day_log_id"]).toBe("day-1");
  });

  it("marking a pin sensitive widens its cell and a wide cell is never refined", async () => {
    const ctx = moduleContext("places");
    await placeSpecimen(ctx, placed());
    const widened = await placeSpecimen(
      ctx,
      placed({ opId: "op-2", sensitive: true, latE5: undefined, lonE5: undefined }),
    );
    expect(widened).toEqual({
      status: "ok",
      value: { cell: "g9009:499:255", coarse: true },
    });
    const kept = await placeSpecimen(
      ctx,
      placed({ opId: "op-3", sensitive: false, latE5: undefined, lonE5: undefined }),
    );
    expect(kept).toEqual({
      status: "ok",
      value: { cell: "g9009:499:255", coarse: true },
    });
    const pin = await pinOf(ctx, "id-1");
    expect(pin["cell"]).toBe("g9009:499:255");
  });

  it("a point out of range is refused", async () => {
    const ctx = moduleContext("places");
    const badLat = await placeSpecimen(ctx, placed({ latE5: 18000001 }));
    expect(badLat.status).toBe("error");
    if (badLat.status === "error") expect(badLat.error.code).toBe("places.rejected");
    const badLon = await placeSpecimen(
      ctx,
      placed({ opId: "op-2", lonE5: 36000001 }),
    );
    expect(badLon.status).toBe("error");
    if (badLon.status === "error") expect(badLon.error.code).toBe("places.rejected");
    const rows = await ctx.db.select("pin", {});
    if (rows.status === "ok") expect(rows.value).toEqual([]);
  });

  it("no point and no pin is refused", async () => {
    const ctx = moduleContext("places");
    const result = await placeSpecimen(
      ctx,
      placed({ latE5: undefined, lonE5: undefined }),
    );
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("places.rejected");
    const rows = await ctx.db.select("pin", {});
    if (rows.status === "ok") expect(rows.value).toEqual([]);
  });
});
