import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { ok } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { contract as placesContract } from "../../places/contract/index.js";
import { addSpecimen } from "../src/op-add-specimen.js";
import { confirmSpecies } from "../src/op-confirm-species.js";
import { createDayLog } from "../src/op-create-day-log.js";
import { recordCounts } from "../src/op-record-counts.js";
import { saveTraits } from "../src/op-save-traits.js";
import { moduleContext } from "./support/context.js";

const NAMES: Record<string, string> = { "taxon-oak": "Quercus robur", "taxon-pine": "Pinus sylvestris" };

function doubles(): Record<string, { operations: Record<string, unknown> }> {
  const keys = createContractDouble(keysContract);
  keys.operations.get_species = async (input: { taxonId: string }) =>
    ok({
      page: {
        head: {
          id: input.taxonId,
          names: { name: NAMES[input.taxonId] ?? "Unknown" },
          facts: { rank: "species", family: "Fagaceae", stats: { photoCount: 0, hasStatus: true } },
        },
        body: { traits: [], similar: [] },
        credits: [],
      },
    });
  const places = createContractDouble(placesContract);
  places.operations.sensitive_policy = async () =>
    ok({ keepCoordinates: true, allowCloud: true, shareCoordinates: true });
  return { keys, places };
}

type Ctx = ReturnType<typeof moduleContext>;

async function logId(ctx: Ctx, opId: string): Promise<string> {
  const log = await createDayLog(ctx, { opId, name: "Walk", day: "2026-11-24T09:00:00.000Z" });
  if (log.status !== "ok") throw new Error("expected the day-log to be created");
  return log.value.dayLog.id;
}

async function specId(ctx: Ctx, dayLogId: string, opId: string): Promise<string> {
  const added = await addSpecimen(ctx, { opId, dayLogId, sensitive: false });
  if (added.status !== "ok") throw new Error("expected the specimen to be added");
  return added.value.specimen.id;
}

async function traits(ctx: Ctx, id: string, opId: string, tie?: boolean): Promise<void> {
  const saved = await saveTraits(ctx, {
    opId,
    specimenId: id,
    traits: [{ trait: "leaf.length", value: "5", unit: "cm" }],
    provenance: {
      via: { lane: "on_device", model: "fern-v1" },
      cost: { costMicros: 5 },
      at: "2026-11-24T09:00:00.000Z",
    },
    ...(tie === true ? { tie } : {}),
  });
  if (saved.status !== "ok") throw new Error("expected the traits to be saved");
}

async function confirmed(ctx: Ctx, id: string, opId: string, taxon: string): Promise<void> {
  const done = await confirmSpecies(ctx, { opId, specimenId: id, taxonId: taxon, rank: "species" });
  if (done.status !== "ok") throw new Error("expected the specimen to be confirmed");
}

describe("recordCounts", () => {
  it("an empty account is 0, 0, 0", async () => {
    const result = await recordCounts(moduleContext("records", doubles()), {});
    expect(result).toEqual(ok({ records: 0, species: 0, tiesResolved: 0 }));
  });

  it("two confirmations of one species count one species", async () => {
    const ctx = moduleContext("records", doubles());
    const log = await logId(ctx, "op-day");
    const first = await specId(ctx, log, "op-a");
    const second = await specId(ctx, log, "op-b");
    await traits(ctx, first, "op-t1");
    await traits(ctx, second, "op-t2");
    await confirmed(ctx, first, "op-c1", "taxon-oak");
    await confirmed(ctx, second, "op-c2", "taxon-oak");
    const result = await recordCounts(ctx, {});
    expect(result).toEqual(ok({ records: 2, species: 1, tiesResolved: 0 }));
  });

  it("resolved ties are counted", async () => {
    const ctx = moduleContext("records", doubles());
    const id = await specId(ctx, await logId(ctx, "op-day"), "op-a");
    await traits(ctx, id, "op-t1", true);
    await traits(ctx, id, "op-t2");
    const result = await recordCounts(ctx, {});
    expect(result).toEqual(ok({ records: 1, species: 0, tiesResolved: 1 }));
  });

  it("the day-log filter restricts all three", async () => {
    const ctx = moduleContext("records", doubles());
    const first = await logId(ctx, "op-day-1");
    const second = await logId(ctx, "op-day-2");
    const kept = await specId(ctx, first, "op-a");
    const tied = await specId(ctx, first, "op-b");
    const other = await specId(ctx, second, "op-c");
    await traits(ctx, kept, "op-t1");
    await traits(ctx, tied, "op-t2", true);
    await traits(ctx, tied, "op-t3");
    await traits(ctx, other, "op-t4");
    await confirmed(ctx, kept, "op-c1", "taxon-oak");
    await confirmed(ctx, other, "op-c2", "taxon-pine");
    expect(await recordCounts(ctx, { dayLogId: first })).toEqual(
      ok({ records: 2, species: 1, tiesResolved: 1 }),
    );
    expect(await recordCounts(ctx, { dayLogId: second })).toEqual(
      ok({ records: 1, species: 1, tiesResolved: 0 }),
    );
  });
});
