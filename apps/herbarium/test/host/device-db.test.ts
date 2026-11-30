// Device database of herbarium: the seven local modules read and write through the
// database and files ports against a real IndexedDB implementation. Run from the
// repository root: pnpm product verify vitest apps/herbarium/test/host/device-db.test.ts --expect 7
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { openDeviceDb } from "../../src/host/device-db.js";

const factory = indexedDB;

describe("herbarium device database", () => {
  it("an inserted row is selected back with its generated id", async () => {
    const store = await openDeviceDb(factory, "herbarium-test-insert");
    try {
      const inserted = await store.db.insert("day_log", { name: "morning walk" });
      expect(inserted.status).toBe("ok");
      if (inserted.status !== "ok") return;
      expect(inserted.value.id).toBe("day_log-1");
      const selected = await store.db.select("day_log", {});
      expect(selected.status).toBe("ok");
      if (selected.status !== "ok") return;
      expect(selected.value).toHaveLength(1);
      expect(selected.value[0]).toMatchObject({
        id: "day_log-1",
        name: "morning walk",
        tenant_id: "device",
      });
      expect(typeof selected.value[0]?.["created_at"]).toBe("string");
      expect(typeof selected.value[0]?.["updated_at"]).toBe("string");
    } finally {
      store.close();
    }
  });

  it("a where with two keys matches strictly", async () => {
    const store = await openDeviceDb(factory, "herbarium-test-where");
    try {
      await store.db.insert("specimen", { lane: "on_device", count: 1 });
      await store.db.insert("specimen", { lane: "on_device", count: "1" });
      await store.db.insert("specimen", { lane: "in_cloud", count: 1 });
      const selected = await store.db.select("specimen", { lane: "on_device", count: 1 });
      expect(selected.status).toBe("ok");
      if (selected.status !== "ok") return;
      expect(selected.value).toHaveLength(1);
      expect(selected.value[0]?.["count"]).toBe(1);
    } finally {
      store.close();
    }
  });

  it("orderBy, offset and limit page the rows", async () => {
    const store = await openDeviceDb(factory, "herbarium-test-page");
    try {
      for (const day of ["2026-11-21", "2026-11-22", "2026-11-23", "2026-11-24", "2026-11-25"]) {
        await store.db.insert("day_log", { day });
      }
      const page = await store.db.select("day_log", {}, { orderBy: "day", offset: 1, limit: 2 });
      expect(page.status).toBe("ok");
      if (page.status !== "ok") return;
      expect(page.value.map((row) => row["day"])).toEqual(["2026-11-22", "2026-11-23"]);
    } finally {
      store.close();
    }
  });

  it("update merges the patch and reports the count", async () => {
    const store = await openDeviceDb(factory, "herbarium-test-update");
    try {
      await store.db.insert("day_log", { lane: "walk", name: "a" });
      await store.db.insert("day_log", { lane: "walk", name: "b" });
      await store.db.insert("day_log", { lane: "stay", name: "c" });
      const updated = await store.db.update("day_log", { lane: "walk" }, { synced: true });
      expect(updated).toEqual({ status: "ok", value: { updated: 2 } });
      const selected = await store.db.select("day_log", { lane: "walk" });
      if (selected.status !== "ok") return;
      expect(selected.value).toHaveLength(2);
      for (const row of selected.value) {
        expect(row["synced"]).toBe(true);
        expect(typeof row["name"]).toBe("string");
      }
    } finally {
      store.close();
    }
  });

  it("delete reports the count", async () => {
    const store = await openDeviceDb(factory, "herbarium-test-delete");
    try {
      await store.db.insert("day_log", { lane: "walk" });
      await store.db.insert("day_log", { lane: "walk" });
      const deleted = await store.db.delete("day_log", { lane: "walk" });
      expect(deleted).toEqual({ status: "ok", value: { deleted: 2 } });
      const selected = await store.db.select("day_log", {});
      if (selected.status !== "ok") return;
      expect(selected.value).toEqual([]);
    } finally {
      store.close();
    }
  });

  it("files put, get, list(prefix) and remove round-trip", async () => {
    const store = await openDeviceDb(factory, "herbarium-test-files");
    try {
      const bytes = new Uint8Array([1, 2, 3, 4]);
      const put = await store.files.put("sync/a.json", bytes, {
        contentType: "application/json",
        retentionClass: "standard_1y",
      });
      expect(put.status).toBe("ok");
      if (put.status !== "ok") return;
      expect(put.value.artifactId).toBe("sync/a.json");
      const got = await store.files.get("sync/a.json");
      expect(got.status).toBe("ok");
      if (got.status !== "ok") return;
      expect(Array.from(got.value)).toEqual([1, 2, 3, 4]);
      await store.files.put("other/b.json", new Uint8Array([9]), {
        contentType: "application/json",
        retentionClass: "standard_1y",
      });
      const listed = await store.files.list("sync/");
      expect(listed.status).toBe("ok");
      if (listed.status !== "ok") return;
      expect(listed.value.map((ref) => ref.artifactId)).toEqual(["sync/a.json"]);
      const removed = await store.files.remove("sync/a.json");
      expect(removed).toEqual({ status: "ok", value: { removed: true } });
      const missing = await store.files.get("sync/a.json");
      expect(missing.status).toBe("error");
    } finally {
      store.close();
    }
  });

  it("a second database name is independent of the first", async () => {
    const first = await openDeviceDb(factory, "herbarium-test-iso-a");
    const second = await openDeviceDb(factory, "herbarium-test-iso-b");
    try {
      await first.db.insert("day_log", { name: "only in a" });
      const selected = await second.db.select("day_log", {});
      expect(selected.status).toBe("ok");
      if (selected.status !== "ok") return;
      expect(selected.value).toEqual([]);
    } finally {
      first.close();
      second.close();
    }
  });
});
