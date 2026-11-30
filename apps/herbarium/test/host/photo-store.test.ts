// Photograph store of herbarium: blobs stay on the device keyed by ref. Run from the
// repository root: pnpm product verify vitest apps/herbarium/test/host/photo-store.test.ts --expect 3
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { openPhotoStore } from "../../src/host/photo-store.js";

const factory = indexedDB;

describe("herbarium photograph store", () => {
  it("a stored photograph is returned with its type", async () => {
    const store = await openPhotoStore(factory, "herbarium-test-photos-put");
    try {
      await store.put("photo-1", new Uint8Array([10, 20, 30]), "image/jpeg");
      const found = await store.get("photo-1");
      expect(found?.mime).toBe("image/jpeg");
      expect(found === null ? [] : Array.from(found.bytes)).toEqual([10, 20, 30]);
    } finally {
      store.close();
    }
  });

  it("an unknown reference is null", async () => {
    const store = await openPhotoStore(factory, "herbarium-test-photos-missing");
    try {
      expect(await store.get("no-such-photo")).toBeNull();
    } finally {
      store.close();
    }
  });

  it("storing a reference twice keeps the last bytes", async () => {
    const store = await openPhotoStore(factory, "herbarium-test-photos-overwrite");
    try {
      await store.put("photo-2", new Uint8Array([1]), "image/png");
      await store.put("photo-2", new Uint8Array([2, 3]), "image/jpeg");
      const found = await store.get("photo-2");
      expect(found?.mime).toBe("image/jpeg");
      expect(found === null ? [] : Array.from(found.bytes)).toEqual([2, 3]);
    } finally {
      store.close();
    }
  });
});
