import { describe, expect, it } from "vitest";
import { err, makeError, ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { SyncDocumentValue } from "../src/sync-document.js";
import { pullRemote } from "../src/sync-pull.js";
import { moduleContext } from "./support/context.js";

type Ctx = ReturnType<typeof moduleContext>;

function doc(patch: Partial<SyncDocumentValue> = {}): SyncDocumentValue {
  return {
    format: "herbarium-sync",
    version: 1,
    syncKey: "key-1",
    revision: 2,
    dayLog: { syncKey: "log-1", name: "Walk", placeName: "", day: "2026-11-24T09:00:00.000Z" },
    specimen: {
      createdAt: "2026-11-24T09:00:00.000Z", state: "confirmed", sensitive: false,
      cloudAllowed: true, lane: "in_cloud", name: "Quercus robur", rank: "species",
      taxonId: "taxon-oak", family: "Fagaceae", tieResolved: false,
      tieLane: "", rejectNote: "", photoCount: 0,
    },
    photos: [],
    traits: [],
    confirmations: [],
    cell: "g100:45000:23000",
    credits: [],
    ...patch,
  };
}

async function stored(ctx: Ctx, key: string, value: SyncDocumentValue): Promise<string> {
  const put = await ctx.files.put(key, new TextEncoder().encode(JSON.stringify(value)), {
    contentType: "application/json",
    retentionClass: "until_deletion",
  });
  if (put.status !== "ok") throw new Error("expected the document to be stored");
  return String(put.value.artifactId);
}

async function seedLocal(ctx: Ctx, revision: number, name: string): Promise<string> {
  const log = await ctx.db.insert("day_log", {
    name: "Local", day: "2026-11-24T09:00:00.000Z", specimen_count: 1,
    sync_key: "log-1", op_id: "op-seed",
  });
  if (log.status !== "ok") throw new Error("expected the day-log to be seeded");
  const spec = await ctx.db.insert("specimen", {
    day_log_id: log.value.id, created_at: "2026-11-24T09:00:00.000Z", photo_count: 0,
    state: "confirmed", sensitive: false, lane: "on_device", name, revision,
    sync_key: "key-1", op_id: "op-seed",
  });
  if (spec.status !== "ok") throw new Error("expected the specimen to be seeded");
  return spec.value.id;
}

async function specimenName(ctx: Ctx): Promise<string | undefined> {
  const found = await ctx.db.select("specimen", { sync_key: "key-1" });
  if (found.status !== "ok") throw new Error("expected the specimen to be readable");
  const row = found.value[0];
  return row === undefined ? undefined : String(row["name"]);
}

describe("pullRemote", () => {
  it("a newer document is applied and counted", async () => {
    const ctx = moduleContext("records");
    const artifactId = await stored(ctx, "sync/key-1/2.json", doc());
    const result = await pullRemote(ctx, new Map([["key-1", { revision: 2, artifactId }]]), 10);
    expect(result).toEqual(ok({ received: 1, unreadable: 0 }));
    expect(await specimenName(ctx)).toBe("Quercus robur");
  });

  it("an older or equal revision is skipped", async () => {
    const ctx = moduleContext("records");
    await seedLocal(ctx, 3, "Local name");
    const artifactId = await stored(ctx, "sync/key-1/2.json", doc());
    const result = await pullRemote(ctx, new Map([["key-1", { revision: 2, artifactId }]]), 10);
    expect(result).toEqual(ok({ received: 0, unreadable: 0 }));
    expect(await specimenName(ctx)).toBe("Local name");
  });

  it("a specimen with an unsent change is not overwritten", async () => {
    const ctx = moduleContext("records");
    const id = await seedLocal(ctx, 1, "Local name");
    const queued = await ctx.db.insert("sync_item", {
      specimen_id: id, revision: 1, queued_at: "2026-11-24T09:00:00.000Z",
      sent: false, sent_at: "", op_id: "op-queue",
    });
    if (queued.status !== "ok") throw new Error("expected the queue to be seeded");
    const artifactId = await stored(ctx, "sync/key-1/2.json", doc());
    const result = await pullRemote(ctx, new Map([["key-1", { revision: 2, artifactId }]]), 10);
    expect(result).toEqual(ok({ received: 0, unreadable: 0 }));
    expect(await specimenName(ctx)).toBe("Local name");
  });

  it("an invalid document is counted unreadable and not applied", async () => {
    const ctx = moduleContext("records");
    const put = await ctx.files.put("sync/key-1/1.json", new TextEncoder().encode("not json"), {
      contentType: "application/json",
      retentionClass: "until_deletion",
    });
    if (put.status !== "ok") throw new Error("expected the file to be stored");
    const artifactId = String(put.value.artifactId);
    const result = await pullRemote(ctx, new Map([["key-1", { revision: 1, artifactId }]]), 10);
    expect(result).toEqual(ok({ received: 0, unreadable: 1 }));
    expect(await specimenName(ctx)).toBeUndefined();
  });

  it("a document that disagrees with its key is unreadable", async () => {
    const ctx = moduleContext("records");
    const wrongKey = await stored(ctx, "sync/key-1/1.json", doc({ syncKey: "other" }));
    const wrongRevision = await stored(ctx, "sync/key-2/1.json", doc({ syncKey: "key-2", revision: 9 }));
    const result = await pullRemote(ctx, new Map([
      ["key-1", { revision: 1, artifactId: wrongKey }],
      ["key-2", { revision: 1, artifactId: wrongRevision }],
    ]), 10);
    expect(result).toEqual(ok({ received: 0, unreadable: 2 }));
    expect(await specimenName(ctx)).toBeUndefined();
  });

  it("a failed read answers records.store_unavailable", async () => {
    const base = moduleContext("records");
    const ctx = {
      ...base,
      files: {
        ...base.files,
        get: async (): Promise<Result<never>> =>
          err(makeError({
            class: "upstream_unavailable",
            code: "store.offline",
            userMessage: "The cloud store is offline.",
            operatorDetail: "store.offline",
            retryable: true,
          })),
      },
    } as unknown as ModuleContext;
    const result = await pullRemote(ctx, new Map([["key-1", { revision: 1, artifactId: "art_1" }]]), 10);
    expect(result.status).toBe("error");
    if (result.status === "error") {
      expect(result.error.code).toBe("records.store_unavailable");
      expect(result.error.class).toBe("upstream_unavailable");
      expect(result.error.operatorDetail).toContain("store.offline");
    }
    expect(await specimenName(base)).toBeUndefined();
  });
});
