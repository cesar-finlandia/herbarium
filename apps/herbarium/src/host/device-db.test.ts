// apps/herbarium/src/host/device-db.test.ts — the device store serializes
// overlapping calls (DP-UI-DASHBOARD: the first outing sheet in seed sessions).
//
// Every store call opens its own IndexedDB connection. Two overlapping reads
// where one must create a missing store (a version upgrade) used to race the
// other's open connection: the upgrade started out blocked and the whole
// select failed with `device.storage` ("open blocked"). On the outing page the
// mount fires two overlapping manage_outing reads (dayLogId "" then set); when
// the outing_target store did not exist yet, the first sheet failed with
// "Something went wrong." and only a reload (store now present) recovered.
// Serializing the store bodies gives the upgrade exclusivity, so overlapping
// reads — including ones that create stores — all succeed.
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { openDeviceDb } from "./device-db.js";

describe("device store contention", () => {
  it("overlapping reads that create missing stores all succeed", async () => {
    const device = await openDeviceDb(indexedDB, "herbarium-device");
    try {
      await device.db.insert("specimen", { name: "oak" });
      const results = await Promise.all([
        device.db.select("specimen", {}),
        device.db.select("confirmation", {}),
        device.db.select("specimen", {}),
        device.db.select("outing_target", {}),
        device.db.select("specimen", {}),
        device.db.select("verdict", {}),
      ]);
      for (const result of results) {
        expect(result.status).toBe("ok");
      }
      const specimens =
        results[0].status === "ok" ? results[0].value : [];
      expect(specimens.length).toBe(1);
    } finally {
      device.close();
    }
  });
});
