import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { ok } from "@fp/kernel";
import { contract as placesContract } from "../../places/contract/index.js";
import { addSpecimen } from "../src/op-add-specimen.js";
import { createDayLog } from "../src/op-create-day-log.js";
import { queuePendingSync } from "../src/op-queue-pending-sync.js";
import { saveTraits } from "../src/op-save-traits.js";
import { moduleContext } from "./support/context.js";

function doubles(): Record<string, { operations: Record<string, unknown> }> {
  const places = createContractDouble(placesContract);
  places.operations.sensitive_policy = async () =>
    ok({ keepCoordinates: true, allowCloud: true, shareCoordinates: true });
  return { places };
}

type Ctx = ReturnType<typeof moduleContext>;

async function specId(ctx: Ctx, op: string): Promise<string> {
  const log = await createDayLog(ctx, { opId: `${op}-day`, name: "Walk", day: "2026-11-24T09:00:00.000Z" });
  if (log.status !== "ok") throw new Error("expected the day-log to be created");
  const added = await addSpecimen(ctx, { opId: `${op}-add`, dayLogId: log.value.dayLog.id, sensitive: false });
  if (added.status !== "ok") throw new Error("expected the specimen to be added");
  return added.value.specimen.id;
}

async function items(ctx: Ctx): Promise<Record<string, unknown>[]> {
  const rows = await ctx.db.select("sync_item", {});
  if (rows.status !== "ok") throw new Error("expected the queue to be readable");
  return rows.value as Record<string, unknown>[];
}

describe("queuePendingSync", () => {
  it("a change is queued and counted", async () => {
    const ctx = moduleContext("records", doubles());
    const id = await specId(ctx, "op-1");
    const result = await queuePendingSync(ctx, { opId: "op-queue", specimenId: id });
    expect(result).toEqual(ok({ pending: 1 }));
    expect(await items(ctx)).toMatchObject([{ specimen_id: id, revision: 1, sent: false }]);
  });

  it("a second change to the same specimen keeps one item with the newer revision", async () => {
    const ctx = moduleContext("records", doubles());
    const id = await specId(ctx, "op-1");
    const first = await queuePendingSync(ctx, { opId: "op-queue-1", specimenId: id });
    expect(first).toEqual(ok({ pending: 1 }));
    const saved = await saveTraits(ctx, {
      opId: "op-traits",
      specimenId: id,
      traits: [{ trait: "leaf.length", value: "5", unit: "cm" }],
      provenance: {
        via: { lane: "on_device", model: "fern-v1" },
        cost: { costMicros: 5 },
        at: "2026-11-24T09:00:00.000Z",
      },
    });
    if (saved.status !== "ok") throw new Error("expected the traits to be saved");
    const second = await queuePendingSync(ctx, { opId: "op-queue-2", specimenId: id });
    expect(second).toEqual(ok({ pending: 1 }));
    expect(await items(ctx)).toMatchObject([{ specimen_id: id, revision: 2, sent: false }]);
  });

  it("an unknown specimen is not_found", async () => {
    const ctx = moduleContext("records", doubles());
    const result = await queuePendingSync(ctx, { opId: "op-queue", specimenId: "id-1" });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("records.not_found");
  });

  it("the same operation id counts once", async () => {
    const ctx = moduleContext("records", doubles());
    const id = await specId(ctx, "op-1");
    const first = await queuePendingSync(ctx, { opId: "op-queue", specimenId: id });
    const second = await queuePendingSync(ctx, { opId: "op-queue", specimenId: id });
    expect(first).toEqual(ok({ pending: 1 }));
    expect(second).toEqual(ok({ pending: 1 }));
    expect(await items(ctx)).toHaveLength(1);
  });
});
