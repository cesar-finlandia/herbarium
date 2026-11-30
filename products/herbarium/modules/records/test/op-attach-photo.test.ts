import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { ok } from "@fp/kernel";
import { contract as placesContract } from "../../places/contract/index.js";
import { addSpecimen } from "../src/op-add-specimen.js";
import { attachPhoto } from "../src/op-attach-photo.js";
import { createDayLog } from "../src/op-create-day-log.js";
import type { In } from "../src/types.js";
import { moduleContext } from "./support/context.js";

function placesDouble(fields: string[] = ["gps", "make"]): Record<string, { operations: Record<string, unknown> }> {
  const places = createContractDouble(placesContract);
  places.operations.sensitive_policy = async () => ok({ keepCoordinates: true, allowCloud: true, shareCoordinates: true });
  places.operations.strip_exif_rules = async () => ok({ location: "stripped" as const, fields });
  return { places };
}

function photoInput(over: Partial<In<"attach_photo">> = {}): In<"attach_photo"> {
  return { opId: "op-1", specimenId: "id-1", photo: { ref: "file:///leaf.jpg", organ: "leaf", size: { width: 10, height: 20 } }, ...over };
}

async function specimenId(ctx: ReturnType<typeof moduleContext>): Promise<string> {
  const log = await createDayLog(ctx, { opId: "op-day", name: "Morning walk", day: "2026-11-24T09:00:00.000Z" });
  if (log.status !== "ok") throw new Error("expected the day-log to be created");
  const added = await addSpecimen(ctx, { opId: "op-add", dayLogId: log.value.dayLog.id, sensitive: false });
  if (added.status !== "ok") throw new Error("expected the specimen to be added");
  return added.value.specimen.id;
}

describe("attachPhoto", () => {
  it("a photograph is attached with its organ and the count grows", async () => {
    const ctx = moduleContext("records", placesDouble());
    const result = await attachPhoto(ctx, photoInput({ specimenId: await specimenId(ctx) }));
    expect(result).toEqual({ status: "ok", value: { photoId: expect.any(String), photoCount: 1 } });
    const rows = await ctx.db.select("photo", {});
    if (rows.status !== "ok") throw new Error("expected the photographs to be readable");
    expect(rows.value[0]).toMatchObject({ organ: "leaf", width: 10, height: 20 });
  });

  it("a seventh photograph is refused", async () => {
    const ctx = moduleContext("records", placesDouble());
    const id = await specimenId(ctx);
    for (let i = 0; i < 6; i += 1) {
      const added = await attachPhoto(ctx, photoInput({ opId: `op-${i}`, specimenId: id }));
      if (added.status !== "ok") throw new Error("expected the photograph to be attached");
    }
    const result = await attachPhoto(ctx, photoInput({ opId: "op-7", specimenId: id }));
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("records.rejected");
    const rows = await ctx.db.select("photo", {});
    if (rows.status === "ok") expect(rows.value).toHaveLength(6);
  });

  it("an unknown specimen is not_found", async () => {
    const result = await attachPhoto(moduleContext("records", placesDouble()), photoInput({ specimenId: "no-such-specimen" }));
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("records.not_found");
  });

  it("the stripped field count comes from the places rules", async () => {
    const ctx = moduleContext("records", placesDouble(["a", "b", "c"]));
    const result = await attachPhoto(ctx, photoInput({ specimenId: await specimenId(ctx) }));
    if (result.status !== "ok") throw new Error("expected the photograph to be attached");
    const rows = await ctx.db.select("photo", { id: result.value.photoId });
    if (rows.status !== "ok") throw new Error("expected the photographs to be readable");
    expect(rows.value[0]?.["stripped_count"]).toBe(3);
  });

  it("the same operation id attaches one photograph", async () => {
    const ctx = moduleContext("records", placesDouble());
    const id = await specimenId(ctx);
    const first = await attachPhoto(ctx, photoInput({ specimenId: id }));
    const second = await attachPhoto(ctx, photoInput({ specimenId: id }));
    expect(second).toEqual(first);
    const rows = await ctx.db.select("photo", {});
    if (rows.status === "ok") expect(rows.value).toHaveLength(1);
    const specimens = await ctx.db.select("specimen", { id });
    if (specimens.status === "ok") expect(specimens.value[0]?.["photo_count"]).toBe(1);
  });
});
