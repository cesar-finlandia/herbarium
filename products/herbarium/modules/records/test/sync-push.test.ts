import { describe, expect, it } from "vitest";
import { createContractDouble } from "@fp/contract/testkit";
import { err, makeError, ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { contract as keysContract } from "../../keys/contract/index.js";
import { contract as placesContract } from "../../places/contract/index.js";
import { addSpecimen } from "../src/op-add-specimen.js";
import { createDayLog } from "../src/op-create-day-log.js";
import { queuePendingSync } from "../src/op-queue-pending-sync.js";
import { pushWaiting } from "../src/sync-push.js";
import { moduleContext } from "./support/context.js";

function doubles(): Record<string, { operations: Record<string, unknown> }> {
  const keys = createContractDouble(keysContract);
  keys.operations.get_species = async () =>
    ok({
      page: {
        head: {
          id: "taxon-oak",
          names: { name: "Quercus robur" },
          facts: { rank: "species", family: "Fagaceae", stats: { photoCount: 0, hasStatus: true } },
        },
        body: { traits: [], similar: [] },
        credits: [],
      },
    });
  const places = createContractDouble(placesContract);
  places.operations.sensitive_policy = async () =>
    ok({ keepCoordinates: true, allowCloud: true, shareCoordinates: true });
  places.operations.strip_exif_rules = async () => ok({ location: "stripped", fields: ["gps"] });
  places.operations.coarse_point = async () => ok({ cell: "g100:45000:23000", coarse: true });
  return { keys, places };
}

type Ctx = ReturnType<typeof moduleContext>;

async function queued(ctx: Ctx, log: string, op: string): Promise<string> {
  const added = await addSpecimen(ctx, { opId: `${op}-add`, dayLogId: log, sensitive: false });
  if (added.status !== "ok") throw new Error("expected the specimen to be added");
  const id = added.value.specimen.id;
  const waiting = await queuePendingSync(ctx, { opId: `${op}-queue`, specimenId: id });
  if (waiting.status !== "ok") throw new Error("expected the change to be queued");
  return id;
}

async function logId(ctx: Ctx, op: string): Promise<string> {
  const log = await createDayLog(ctx, { opId: `${op}-day`, name: "Walk", day: "2026-11-24T09:00:00.000Z" });
  if (log.status !== "ok") throw new Error("expected the day-log to be created");
  return log.value.dayLog.id;
}

async function keys(ctx: Ctx): Promise<string[]> {
  const listed = await ctx.files.list("sync/");
  if (listed.status !== "ok") throw new Error("expected the files to be listed");
  return listed.value.map((ref) => ref.key);
}

async function syncKey(ctx: Ctx, id: string): Promise<string> {
  const found = await ctx.db.select("specimen", { id });
  if (found.status !== "ok" || found.value[0] === undefined) throw new Error("expected the row");
  return String(found.value[0]["sync_key"]);
}

function offline(ctx: Ctx, failOn: number): Ctx {
  let calls = 0;
  return {
    ...ctx,
    files: {
      ...ctx.files,
      put: async (key: string, body: Uint8Array, meta: never): Promise<Result<never>> => {
        calls += 1;
        if (calls >= failOn) {
          return err(makeError({
            class: "upstream_unavailable",
            code: "store.unavailable",
            userMessage: "The cloud store is offline.",
            operatorDetail: "store.unavailable",
            retryable: true,
          }));
        }
        return ctx.files.put(key, body, meta) as unknown as Result<never>;
      },
    },
  } as unknown as ModuleContext;
}

describe("pushWaiting", () => {
  it("queued items are sent in queue order, once each", async () => {
    const ctx = moduleContext("records", doubles());
    const log = await logId(ctx, "op-1");
    const first = await queued(ctx, log, "op-a");
    const second = await queued(ctx, log, "op-b");
    const result = await pushWaiting(ctx, new Map(), 10);
    expect(result).toEqual(ok({ sent: 2, pending: 0 }));
    expect(await keys(ctx)).toEqual([`sync/${await syncKey(ctx, first)}/1.json`, `sync/${await syncKey(ctx, second)}/1.json`]);
    expect(await pushWaiting(ctx, new Map(), 10)).toEqual(ok({ sent: 0, pending: 0 }));
  });

  it("the key holds the sync key and the revision", async () => {
    const ctx = moduleContext("records", doubles());
    const log = await logId(ctx, "op-1");
    const id = await queued(ctx, log, "op-a");
    const result = await pushWaiting(ctx, new Map(), 10);
    expect(result).toEqual(ok({ sent: 1, pending: 0 }));
    expect(await keys(ctx)).toEqual([`sync/${await syncKey(ctx, id)}/1.json`]);
  });

  it("a stored newer version makes this change the next revision", async () => {
    const ctx = moduleContext("records", doubles());
    const log = await logId(ctx, "op-1");
    const id = await queued(ctx, log, "op-a");
    const key = await syncKey(ctx, id);
    const result = await pushWaiting(ctx, new Map([[key, { revision: 5, artifactId: "art_9" }]]), 10);
    expect(result).toEqual(ok({ sent: 1, pending: 0 }));
    expect(await keys(ctx)).toEqual([`sync/${key}/6.json`]);
    const found = await ctx.db.select("specimen", { id });
    if (found.status !== "ok") throw new Error("expected the specimen to be readable");
    expect(found.value[0]?.["revision"]).toBe(6);
  });

  it("a failure with nothing sent answers records.store_unavailable and keeps the item", async () => {
    const ctx = moduleContext("records", doubles());
    const log = await logId(ctx, "op-1");
    await queued(ctx, log, "op-a");
    const result = await pushWaiting(offline(ctx, 1), new Map(), 10);
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("records.store_unavailable");
    const items = await ctx.db.select("sync_item", {});
    if (items.status !== "ok") throw new Error("expected the queue to be readable");
    expect(items.value.map((row) => row["sent"])).toEqual([false]);
    expect(await keys(ctx)).toEqual([]);
  });

  it("a failure after one success returns sent 1 and the rest pending", async () => {
    const ctx = moduleContext("records", doubles());
    const log = await logId(ctx, "op-1");
    await queued(ctx, log, "op-a");
    await queued(ctx, log, "op-b");
    const result = await pushWaiting(offline(ctx, 2), new Map(), 10);
    expect(result).toEqual(ok({ sent: 1, pending: 1 }));
  });

  it("an item of a deleted specimen is closed and not counted", async () => {
    const ctx = moduleContext("records");
    const made = await ctx.db.insert("sync_item", {
      specimen_id: "gone", revision: 1, queued_at: "2026-11-24T09:00:00.000Z",
      sent: false, sent_at: "", op_id: "op-queue",
    });
    if (made.status !== "ok") throw new Error("expected the item to be seeded");
    const result = await pushWaiting(ctx, new Map(), 10);
    expect(result).toEqual(ok({ sent: 0, pending: 0 }));
    const items = await ctx.db.select("sync_item", {});
    if (items.status !== "ok") throw new Error("expected the queue to be readable");
    expect(items.value.map((row) => row["sent"])).toEqual([true]);
  });
});
