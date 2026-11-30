import { describe, expect, it } from "vitest";
import { err, makeError, ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { deleteRecords } from "../src/op-delete-records.js";
import { moduleContext } from "./support/context.js";

type Ctx = ReturnType<typeof moduleContext>;

async function seed(ctx: Ctx): Promise<number> {
  const log = await ctx.db.insert("day_log", { name: "Walk", day: "2026-11-24T09:00:00.000Z" });
  const spec = await ctx.db.insert("specimen", { day_log_id: "id-1", state: "draft" });
  const photo = await ctx.db.insert("photo", { specimen_id: "id-1" });
  const trait = await ctx.db.insert("trait_record", { specimen_id: "id-1" });
  const conf = await ctx.db.insert("confirmation", { specimen_id: "id-1" });
  const target = await ctx.db.insert("outing_target", { day_log_id: "id-1" });
  const item = await ctx.db.insert("sync_item", { specimen_id: "id-1" });
  const ids = [log, spec, photo, trait, conf, target, item];
  if (ids.some((made) => made.status !== "ok")) throw new Error("expected the seed to be inserted");
  return ids.length;
}

describe("deleteRecords", () => {
  it("every entity is emptied and the count is returned", async () => {
    const ctx = moduleContext("records");
    const expected = await seed(ctx);
    const result = await deleteRecords(ctx, { opId: "op-1" });
    expect(result).toEqual(ok({ removed: expected }));
    for (const entity of ["sync_item", "outing_target", "confirmation", "trait_record", "photo", "specimen", "day_log"]) {
      const rows = await ctx.db.select(entity, {});
      if (rows.status !== "ok") throw new Error(`expected ${entity} to be readable`);
      expect(rows.value).toEqual([]);
    }
  });

  it("a second call removes nothing", async () => {
    const ctx = moduleContext("records");
    await seed(ctx);
    const first = await deleteRecords(ctx, { opId: "op-1" });
    expect(first.status).toBe("ok");
    expect(await deleteRecords(ctx, { opId: "op-2" })).toEqual(ok({ removed: 0 }));
  });

  it("a store that cannot be listed deletes nothing", async () => {
    const base = moduleContext("records");
    await seed(base);
    const ctx = {
      ...base,
      files: {
        ...base.files,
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
    const result = await deleteRecords(ctx, { opId: "op-1" });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("records.store_unavailable");
    const logs = await base.db.select("day_log", {});
    if (logs.status !== "ok") throw new Error("expected day_log to be readable");
    expect(logs.value).toHaveLength(1);
    const specimens = await base.db.select("specimen", {});
    if (specimens.status !== "ok") throw new Error("expected specimen to be readable");
    expect(specimens.value).toHaveLength(1);
  });

  it("a document that cannot be removed deletes nothing", async () => {
    const base = moduleContext("records");
    await seed(base);
    const stored = await base.files.put("sync/key/1.json", new Uint8Array([1]), {
      contentType: "application/json",
      retentionClass: "until_deletion",
    });
    if (stored.status !== "ok") throw new Error("expected the file to be stored");
    const ctx = {
      ...base,
      files: {
        ...base.files,
        remove: async (): Promise<Result<never>> =>
          err(makeError({
            class: "upstream_unavailable",
            code: "store.unavailable",
            userMessage: "The cloud store is offline.",
            operatorDetail: "store.unavailable",
            retryable: true,
          })),
      },
    } as unknown as ModuleContext;
    const result = await deleteRecords(ctx, { opId: "op-1" });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("records.store_unavailable");
    const logs = await base.db.select("day_log", {});
    if (logs.status !== "ok") throw new Error("expected day_log to be readable");
    expect(logs.value).toHaveLength(1);
  });

  it("exports and sync files are removed when removal exists", async () => {
    const base = moduleContext("records");
    const removed: string[] = [];
    const ctx = {
      ...base,
      files: {
        ...base.files,
        remove: async (artifactId: string) => {
          removed.push(artifactId);
          return ok({ removed: true });
        },
      },
    } as unknown as ModuleContext;
    const first = await ctx.files.put("exports/pack.json", new Uint8Array([1]), {
      contentType: "application/json",
      retentionClass: "until_deletion",
    });
    const second = await ctx.files.put("sync/spec/rev.json", new Uint8Array([2]), {
      contentType: "application/json",
      retentionClass: "until_deletion",
    });
    if (first.status !== "ok" || second.status !== "ok") throw new Error("expected files to be stored");
    const result = await deleteRecords(ctx, { opId: "op-1" });
    expect(result).toEqual(ok({ removed: 0 }));
    expect(removed.sort()).toEqual([first.value.artifactId, second.value.artifactId].sort());
  });
});
