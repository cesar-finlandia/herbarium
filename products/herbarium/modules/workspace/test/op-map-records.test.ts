import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { ok } from "@fp/kernel";
import { contract as placesContract } from "../../places/contract/index.js";
import { contract as recordsContract } from "../../records/contract/index.js";
import { mapRecords } from "../src/op-map-records.js";
import { moduleContext } from "./support/context.js";

function head(id: string, state: "draft" | "tied" | "awaiting" | "confirmed" | "rejected"): unknown {
  return { id, ref: { dayLogId: "dl-1", createdAt: "2026-11-24T09:00:00.000Z", photoCount: 1 }, status: { identity: {}, flags: { state, sensitive: false } } };
}

function harness(): { ctx: ReturnType<typeof moduleContext> } {
  const records = createContractDouble(recordsContract);
  records.operations.list_records = async () => ok({ items: [head("sp-1", "confirmed"), head("sp-2", "tied")], nextCursor: "cursor-1" });
  const places = createContractDouble(placesContract);
  places.operations.pins_for_view = async () => ok({
    pins: [
      { specimenId: "sp-1", where: { cell: "c1", coarse: false }, state: "draft" as const },
      { specimenId: "sp-2", where: { cell: "c2", coarse: true }, state: "draft" as const },
      { specimenId: "sp-9", where: { cell: "c9", coarse: false }, state: "draft" as const },
    ],
    withheld: 1,
  });
  places.operations.cluster_pins = async () => ok({ clusters: 2, cells: ["c1", "c2"] });
  return { ctx: moduleContext("workspace", { records, places }) };
}

describe("map_records", () => {
  it("pins take the state of the records", async () => {
    const h = harness();
    const out = await mapRecords(h.ctx, { zoom: 5 });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.pins).toEqual([
      { specimenId: "sp-1", where: { cell: "c1", coarse: false }, state: "confirmed" },
      { specimenId: "sp-2", where: { cell: "c2", coarse: true }, state: "tied" },
    ]);
  });

  it("a pin whose record is not listed is dropped", async () => {
    const h = harness();
    const out = await mapRecords(h.ctx, { dayLogId: "dl-1", zoom: 5 });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.pins.some((p) => p.specimenId === "sp-9")).toBe(false);
  });

  it("clusters come from the places module", async () => {
    const h = harness();
    const out = await mapRecords(h.ctx, { zoom: 5 });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.clusters).toBe(2);
  });

  it("withheld comes from the places module", async () => {
    const h = harness();
    const out = await mapRecords(h.ctx, { zoom: 5 });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(out.value.withheld).toBe(1);
  });
});
