import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { ok } from "@fp/kernel";
import { contract as placesContract } from "../../places/contract/index.js";
import { addSpecimen } from "../src/op-add-specimen.js";
import { createDayLog } from "../src/op-create-day-log.js";
import type { In } from "../src/types.js";
import { moduleContext } from "./support/context.js";

function placesDouble(): Record<string, { operations: Record<string, unknown> }> {
  const places = createContractDouble(placesContract);
  places.operations.sensitive_policy = async (input: { sensitive: boolean }) => ok({ keepCoordinates: !input.sensitive, allowCloud: !input.sensitive, shareCoordinates: !input.sensitive });
  return { places };
}

function specimenInput(over: Partial<In<"add_specimen">> = {}): In<"add_specimen"> {
  return { opId: "op-1", dayLogId: "id-1", sensitive: false, ...over };
}

async function dayLogId(ctx: ReturnType<typeof moduleContext>): Promise<string> {
  const made = await createDayLog(ctx, { opId: "op-day", name: "Morning walk", day: "2026-11-24T09:00:00.000Z" });
  if (made.status !== "ok") throw new Error("expected the day-log to be created");
  return made.value.dayLog.id;
}

describe("addSpecimen", () => {
  it("a specimen is added as a draft and the day-log count grows", async () => {
    const ctx = moduleContext("records", placesDouble());
    const result = await addSpecimen(ctx, specimenInput({ dayLogId: await dayLogId(ctx) }));
    expect(result).toEqual({ status: "ok", value: { specimen: { id: expect.any(String), ref: { dayLogId: expect.any(String), createdAt: expect.any(String), photoCount: 0 }, status: { identity: {}, flags: { state: "draft", sensitive: false } } } } });
    const logs = await ctx.db.select("day_log", {});
    if (logs.status !== "ok") throw new Error("expected the day-logs to be readable");
    expect(logs.value[0]?.["specimen_count"]).toBe(1);
  });

  it("a sensitive specimen is not allowed in the cloud", async () => {
    const ctx = moduleContext("records", placesDouble());
    const result = await addSpecimen(ctx, specimenInput({ dayLogId: await dayLogId(ctx), sensitive: true }));
    if (result.status !== "ok") throw new Error("expected the specimen to be added");
    expect(result.value.specimen.status.flags.sensitive).toBe(true);
    const rows = await ctx.db.select("specimen", { id: result.value.specimen.id });
    if (rows.status !== "ok") throw new Error("expected the specimens to be readable");
    expect(rows.value[0]).toMatchObject({ sensitive: true, cloud_allowed: false });
  });

  it("an unknown day-log is not_found", async () => {
    const result = await addSpecimen(moduleContext("records", placesDouble()), specimenInput({ dayLogId: "no-such-log" }));
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("records.not_found");
  });

  it("the same operation id adds one specimen", async () => {
    const ctx = moduleContext("records", placesDouble());
    const logId = await dayLogId(ctx);
    const first = await addSpecimen(ctx, specimenInput({ dayLogId: logId }));
    const second = await addSpecimen(ctx, specimenInput({ dayLogId: logId }));
    expect(second).toEqual(first);
    const rows = await ctx.db.select("specimen", {});
    if (rows.status === "ok") expect(rows.value).toHaveLength(1);
    const logs = await ctx.db.select("day_log", { id: logId });
    if (logs.status === "ok") expect(logs.value[0]?.["specimen_count"]).toBe(1);
  });
});
