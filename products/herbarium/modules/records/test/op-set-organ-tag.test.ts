import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { ok } from "@fp/kernel";
import { contract as placesContract } from "../../places/contract/index.js";
import { addSpecimen } from "../src/op-add-specimen.js";
import { attachPhoto } from "../src/op-attach-photo.js";
import { createDayLog } from "../src/op-create-day-log.js";
import { setOrganTag } from "../src/op-set-organ-tag.js";
import { moduleContext } from "./support/context.js";

function placesDouble(): Record<string, { operations: Record<string, unknown> }> {
  const places = createContractDouble(placesContract);
  places.operations.sensitive_policy = async () => ok({ keepCoordinates: true, allowCloud: true, shareCoordinates: true });
  places.operations.strip_exif_rules = async () => ok({ location: "stripped" as const, fields: [] });
  return { places };
}

async function photoId(ctx: ReturnType<typeof moduleContext>): Promise<string> {
  const log = await createDayLog(ctx, { opId: "op-day", name: "Morning walk", day: "2026-11-24T09:00:00.000Z" });
  if (log.status !== "ok") throw new Error("expected the day-log to be created");
  const added = await addSpecimen(ctx, { opId: "op-add", dayLogId: log.value.dayLog.id, sensitive: false });
  if (added.status !== "ok") throw new Error("expected the specimen to be added");
  const attached = await attachPhoto(ctx, { opId: "op-photo", specimenId: added.value.specimen.id, photo: { ref: "file:///leaf.jpg", organ: "leaf", size: { width: 10, height: 20 } } });
  if (attached.status !== "ok") throw new Error("expected the photograph to be attached");
  return attached.value.photoId;
}

describe("setOrganTag", () => {
  it("the organ tag changes", async () => {
    const ctx = moduleContext("records", placesDouble());
    const id = await photoId(ctx);
    const result = await setOrganTag(ctx, { opId: "op-1", photoId: id, organ: "flower" });
    expect(result).toEqual({ status: "ok", value: { photoId: id, organ: "flower" } });
    const rows = await ctx.db.select("photo", { id });
    if (rows.status === "ok") expect(rows.value[0]?.["organ"]).toBe("flower");
  });

  it("an unknown photograph is not_found", async () => {
    const result = await setOrganTag(moduleContext("records"), { opId: "op-1", photoId: "no-such-photo", organ: "flower" });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("records.not_found");
  });
});
