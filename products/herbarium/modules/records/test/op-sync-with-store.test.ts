import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { contract as placesContract } from "../../places/contract/index.js";
import { addSpecimen } from "../src/op-add-specimen.js";
import { attachPhoto } from "../src/op-attach-photo.js";
import { confirmSpecies } from "../src/op-confirm-species.js";
import { createDayLog } from "../src/op-create-day-log.js";
import { queuePendingSync } from "../src/op-queue-pending-sync.js";
import { saveTraits } from "../src/op-save-traits.js";
import { syncWithStore } from "../src/op-sync-with-store.js";
import { moduleContext } from "./support/context.js";

const NAMES: Record<string, string> = { "taxon-oak": "Quercus robur", "taxon-pine": "Pinus sylvestris" };
const FAMILIES: Record<string, string> = { "taxon-oak": "Fagaceae", "taxon-pine": "Pinaceae" };
const CREDITS: Record<string, string[]> = {
  "taxon-oak": ["Oak key by A. Uthor."],
  "taxon-pine": ["Pine key by B. Otany."],
};

function doubles(cell: string): Record<string, { operations: Record<string, unknown> }> {
  const keys = createContractDouble(keysContract);
  keys.operations.get_species = async (input: { taxonId: string }) =>
    ok({
      page: {
        head: {
          id: input.taxonId,
          names: { name: NAMES[input.taxonId] ?? "Unknown" },
          facts: { rank: "species", family: FAMILIES[input.taxonId] ?? "Unknown", stats: { photoCount: 0, hasStatus: true } },
        },
        body: { traits: [], similar: [] },
        credits: CREDITS[input.taxonId] ?? [],
      },
    });
  const places = createContractDouble(placesContract);
  places.operations.sensitive_policy = async () =>
    ok({ keepCoordinates: true, allowCloud: true, shareCoordinates: true });
  places.operations.strip_exif_rules = async () => ok({ location: "stripped", fields: ["gps"] });
  places.operations.coarse_point = async () => ok({ cell, coarse: true });
  return { keys, places };
}

type Ctx = ReturnType<typeof moduleContext>;

function pair(): { a: Ctx; b: Ctx } {
  const a = moduleContext("records", doubles("g100:45000:23000"));
  const b = moduleContext("records", doubles("g200:45001:23001"));
  return { a, b: { ...b, files: a.files } };
}

async function logId(ctx: Ctx, op: string): Promise<string> {
  const log = await createDayLog(ctx, { opId: `${op}-day`, name: "Walk", day: "2026-11-24T09:00:00.000Z" });
  if (log.status !== "ok") throw new Error("expected the day-log to be created");
  return log.value.dayLog.id;
}

async function captured(ctx: Ctx, log: string, op: string): Promise<string> {
  const added = await addSpecimen(ctx, { opId: `${op}-add`, dayLogId: log, sensitive: false });
  if (added.status !== "ok") throw new Error("expected the specimen to be added");
  const id = added.value.specimen.id;
  const photo = await attachPhoto(ctx, {
    opId: `${op}-photo`,
    specimenId: id,
    photo: { ref: "photo-1", organ: "leaf", size: { width: 800, height: 600 } },
  });
  if (photo.status !== "ok") throw new Error("expected the photo to be attached");
  const saved = await saveTraits(ctx, {
    opId: `${op}-traits`,
    specimenId: id,
    traits: [{ trait: "leaf.length", value: "5", unit: "cm" }],
    provenance: {
      via: { lane: "on_device", model: "fern-v1" },
      cost: { costMicros: 5, callId: "call-1" },
      at: "2026-11-24T09:00:00.000Z",
    },
  });
  if (saved.status !== "ok") throw new Error("expected the traits to be saved");
  const done = await confirmSpecies(ctx, { opId: `${op}-confirm`, specimenId: id, taxonId: "taxon-oak", rank: "species" });
  if (done.status !== "ok") throw new Error("expected the specimen to be confirmed");
  const waiting = await queuePendingSync(ctx, { opId: `${op}-queue`, specimenId: id });
  if (waiting.status !== "ok") throw new Error("expected the change to be queued");
  return id;
}

async function onlySpecimen(ctx: Ctx): Promise<Record<string, unknown>> {
  const found = await ctx.db.select("specimen", {});
  if (found.status !== "ok" || found.value[0] === undefined) throw new Error("expected one specimen");
  return found.value[0];
}

describe("syncWithStore", () => {
  it("a record captured on device A arrives on device B with its lanes", async () => {
    const { a, b } = pair();
    const id = await captured(a, await logId(a, "op-a"), "op-a");
    const before = await onlySpecimen(a);
    expect(await syncWithStore(a, { opId: "op-a-sync" })).toEqual(ok({ sent: 1, pending: 0, received: 0, unreadable: 0 }));
    expect(await syncWithStore(b, { opId: "op-b-sync" })).toEqual(ok({ sent: 0, pending: 0, received: 1, unreadable: 0 }));
    const arrived = await onlySpecimen(b);
    expect(String(arrived["sync_key"])).toBe(String(before["sync_key"]));
    expect(arrived).toMatchObject({
      state: "confirmed", sensitive: false, lane: "on_device", name: "Quercus robur",
      rank: "species", taxon_id: "taxon-oak", family: "Fagaceae", revision: 4,
      cell: "g100:45000:23000", created_at: before["created_at"],
      credits: JSON.stringify(["Oak key by A. Uthor."]),
    });
    const traits = await b.db.select("trait_record", {});
    if (traits.status !== "ok") throw new Error("expected the traits to be readable");
    expect(traits.value).toMatchObject([{
      trait: "leaf.length", lane: "on_device", model: "fern-v1",
      cost_micros: 5, call_id: "call-1",
    }]);
    expect(id).not.toBe("");
  });

  it("a second sync sends and receives nothing", async () => {
    const { a, b } = pair();
    await captured(a, await logId(a, "op-a"), "op-a");
    expect(await syncWithStore(a, { opId: "op-a-sync" })).toEqual(ok({ sent: 1, pending: 0, received: 0, unreadable: 0 }));
    expect(await syncWithStore(b, { opId: "op-b-sync" })).toEqual(ok({ sent: 0, pending: 0, received: 1, unreadable: 0 }));
    expect(await syncWithStore(a, { opId: "op-a-sync-2" })).toEqual(ok({ sent: 0, pending: 0, received: 0, unreadable: 0 }));
    expect(await syncWithStore(b, { opId: "op-b-sync-2" })).toEqual(ok({ sent: 0, pending: 0, received: 0, unreadable: 0 }));
  });

  it("a confirmation made on B arrives on A", async () => {
    const { a, b } = pair();
    const log = await logId(a, "op-a");
    const added = await addSpecimen(a, { opId: "op-a-add", dayLogId: log, sensitive: false });
    if (added.status !== "ok") throw new Error("expected the specimen to be added");
    const id = added.value.specimen.id;
    const saved = await saveTraits(a, {
      opId: "op-a-traits",
      specimenId: id,
      traits: [{ trait: "leaf.length", value: "5", unit: "cm" }],
      provenance: {
        via: { lane: "on_device", model: "fern-v1" },
        cost: { costMicros: 5, callId: "call-1" },
        at: "2026-11-24T09:00:00.000Z",
      },
    });
    if (saved.status !== "ok") throw new Error("expected the traits to be saved");
    const waiting = await queuePendingSync(a, { opId: "op-a-queue", specimenId: id });
    if (waiting.status !== "ok") throw new Error("expected the change to be queued");
    expect(await syncWithStore(a, { opId: "op-a-sync" })).toEqual(ok({ sent: 1, pending: 0, received: 0, unreadable: 0 }));
    expect(await syncWithStore(b, { opId: "op-b-sync" })).toEqual(ok({ sent: 0, pending: 0, received: 1, unreadable: 0 }));
    const arrived = await onlySpecimen(b);
    expect(arrived["state"]).toBe("awaiting");
    const done = await confirmSpecies(
      b, { opId: "op-b-confirm", specimenId: String(arrived["id"]), taxonId: "taxon-pine", rank: "species" },
    );
    if (done.status !== "ok") throw new Error("expected the specimen to be confirmed on B");
    const queued = await queuePendingSync(b, { opId: "op-b-queue", specimenId: String(arrived["id"]) });
    if (queued.status !== "ok") throw new Error("expected the confirmation to be queued");
    expect(await syncWithStore(b, { opId: "op-b-sync-2" })).toEqual(ok({ sent: 1, pending: 0, received: 0, unreadable: 0 }));
    expect(await syncWithStore(a, { opId: "op-a-sync-2" })).toEqual(ok({ sent: 0, pending: 0, received: 1, unreadable: 0 }));
    const home = await onlySpecimen(a);
    expect(home).toMatchObject({ state: "confirmed", taxon_id: "taxon-pine", family: "Pinaceae" });
  });

  it("a store that cannot be listed answers records.store_unavailable and changes nothing", async () => {
    const { a } = pair();
    await captured(a, await logId(a, "op-a"), "op-a");
    const offline = {
      ...a,
      files: {
        ...a.files,
        list: async (): Promise<Result<never>> =>
          err(makeError({
            class: "upstream_unavailable",
            code: "store.unavailable",
            userMessage: "The cloud store is offline.",
            operatorDetail: "store.unavailable",
            retryable: true,
          })),
      },
    } as unknown as ModuleContext;
    const result = await syncWithStore(offline, { opId: "op-a-sync" });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("records.store_unavailable");
    const items = await a.db.select("sync_item", {});
    if (items.status !== "ok") throw new Error("expected the queue to be readable");
    expect(items.value.map((row) => row["sent"])).toEqual([false]);
  });

  it("the limit bounds each direction", async () => {
    const { a, b } = pair();
    const log = await logId(a, "op-a");
    await captured(a, log, "op-a");
    const secondAdded = await addSpecimen(a, { opId: "op-b-add", dayLogId: log, sensitive: false });
    if (secondAdded.status !== "ok") throw new Error("expected the specimen to be added");
    const queued = await queuePendingSync(a, { opId: "op-b-queue", specimenId: secondAdded.value.specimen.id });
    if (queued.status !== "ok") throw new Error("expected the change to be queued");
    expect(await syncWithStore(a, { opId: "op-a-sync", limit: 1 })).toEqual(ok({ sent: 1, pending: 1, received: 0, unreadable: 0 }));
    expect(await syncWithStore(a, { opId: "op-a-sync-2", limit: 1 })).toEqual(ok({ sent: 1, pending: 0, received: 0, unreadable: 0 }));
    expect(await syncWithStore(b, { opId: "op-b-sync", limit: 1 })).toEqual(ok({ sent: 0, pending: 0, received: 1, unreadable: 0 }));
    expect(await syncWithStore(b, { opId: "op-b-sync-2", limit: 1 })).toEqual(ok({ sent: 0, pending: 0, received: 1, unreadable: 0 }));
    expect(await syncWithStore(b, { opId: "op-b-sync-3", limit: 1 })).toEqual(ok({ sent: 0, pending: 0, received: 0, unreadable: 0 }));
  });
});
