import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { ok } from "@fp/kernel";
import { contract as placesContract } from "../../places/contract/index.js";
import { addSpecimen } from "../src/op-add-specimen.js";
import { createDayLog } from "../src/op-create-day-log.js";
import { saveTraits } from "../src/op-save-traits.js";
import type { In } from "../src/types.js";
import { moduleContext } from "./support/context.js";

function placesDouble(): Record<string, { operations: Record<string, unknown> }> {
  const places = createContractDouble(placesContract);
  places.operations.sensitive_policy = async () => ok({ keepCoordinates: true, allowCloud: true, shareCoordinates: true });
  return { places };
}

function traitsInput(over: Partial<In<"save_traits">> = {}): In<"save_traits"> {
  return {
    opId: "op-1",
    specimenId: "id-1",
    traits: [{ trait: "leaf.length", value: "5", unit: "cm" }],
    provenance: { via: { lane: "on_device", model: "fern-v1" }, cost: { costMicros: 5, callId: "call-1" }, at: "2026-11-24T09:00:00.000Z" },
    ...over,
  };
}

async function specimenId(ctx: ReturnType<typeof moduleContext>): Promise<string> {
  const log = await createDayLog(ctx, { opId: "op-day", name: "Morning walk", day: "2026-11-24T09:00:00.000Z" });
  if (log.status !== "ok") throw new Error("expected the day-log to be created");
  const added = await addSpecimen(ctx, { opId: "op-add", dayLogId: log.value.dayLog.id, sensitive: false });
  if (added.status !== "ok") throw new Error("expected the specimen to be added");
  return added.value.specimen.id;
}

describe("saveTraits", () => {
  it("saved traits move a draft to awaiting and store the provenance", async () => {
    const ctx = moduleContext("records", placesDouble());
    const result = await saveTraits(ctx, traitsInput({ specimenId: await specimenId(ctx) }));
    expect(result).toEqual({ status: "ok", value: { specimen: { id: expect.any(String), ref: expect.any(Object), status: { identity: {}, flags: { state: "awaiting", lane: "on_device", sensitive: false } } } } });
    const rows = await ctx.db.select("trait_record", {});
    if (rows.status !== "ok") throw new Error("expected the traits to be readable");
    expect(rows.value).toHaveLength(1);
    expect(rows.value[0]).toMatchObject({ trait: "leaf.length", value: "5", unit: "cm", lane: "on_device", model: "fern-v1", cost_micros: 5, call_id: "call-1" });
  });

  it("tie true makes the state tied", async () => {
    const ctx = moduleContext("records", placesDouble());
    const result = await saveTraits(ctx, traitsInput({ specimenId: await specimenId(ctx), tie: true }));
    if (result.status !== "ok") throw new Error("expected the traits to be saved");
    expect(result.value.specimen.status.flags.state).toBe("tied");
  });

  it("saving again with tie false resolves the tie and records the lane", async () => {
    const ctx = moduleContext("records", placesDouble());
    const id = await specimenId(ctx);
    await saveTraits(ctx, traitsInput({ opId: "op-1", specimenId: id, tie: true }));
    const result = await saveTraits(ctx, traitsInput({ opId: "op-2", specimenId: id, tie: false, provenance: { via: { lane: "in_cloud", model: "fern-v2" }, cost: { costMicros: 7 }, at: "2026-11-24T10:00:00.000Z" } }));
    if (result.status !== "ok") throw new Error("expected the traits to be saved");
    expect(result.value.specimen.status.flags.state).toBe("awaiting");
    const rows = await ctx.db.select("specimen", { id });
    if (rows.status !== "ok") throw new Error("expected the specimens to be readable");
    expect(rows.value[0]).toMatchObject({ tie_resolved: true, tie_lane: "in_cloud" });
  });

  it("a confirmed record cannot change its traits", async () => {
    const ctx = moduleContext("records", placesDouble());
    const id = await specimenId(ctx);
    await ctx.db.update("specimen", { id }, { state: "confirmed" });
    const result = await saveTraits(ctx, traitsInput({ specimenId: id }));
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("records.conflict");
    const rows = await ctx.db.select("trait_record", { specimen_id: id });
    if (rows.status === "ok") expect(rows.value).toEqual([]);
  });

  it("the same operation id changes nothing", async () => {
    const ctx = moduleContext("records", placesDouble());
    const id = await specimenId(ctx);
    const first = await saveTraits(ctx, traitsInput({ specimenId: id }));
    const second = await saveTraits(ctx, traitsInput({ specimenId: id }));
    expect(second).toEqual(first);
    const traits = await ctx.db.select("trait_record", { specimen_id: id });
    if (traits.status === "ok") expect(traits.value).toHaveLength(1);
    const rows = await ctx.db.select("specimen", { id });
    if (rows.status === "ok") expect(rows.value[0]?.["revision"]).toBe(2);
  });

  it("an unknown specimen is not_found", async () => {
    const result = await saveTraits(moduleContext("records"), traitsInput({ specimenId: "no-such-specimen" }));
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("records.not_found");
  });
});
