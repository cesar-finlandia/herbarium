// Browser host of herbarium: the page calls every operation through one host, seven
// modules on the device and the rest over HTTP. Run from the repository root:
// pnpm product verify vitest apps/herbarium/test/host/browser-host.test.ts --expect 4
import "fake-indexeddb/auto";
import { describe, expect, it, vi } from "vitest";
import type { AiPort, DbPort, FilesPort } from "@fp/contract";
import { err, makeError } from "@fp/kernel";
import { contract as circleContract } from "../../../../products/herbarium/modules/circle/contract/index.js";
import { contract as recordsContract } from "../../../../products/herbarium/modules/records/contract/index.js";
import { contract as workspaceContract } from "../../../../products/herbarium/modules/workspace/contract/index.js";

const sharedCloudDocs = vi.hoisted(() => new Map<string, string>());

vi.mock("../../src/host/firestore-port.js", () => ({
  SYNC_TIMEOUT_MS: 15000,
  createFirestoreSync: () => ({
    port: {
      put: async (path: string, json: string) => {
        sharedCloudDocs.set(path, json);
      },
      list: async (collectionPath: string) =>
        [...sharedCloudDocs.keys()]
          .filter((path) => path.startsWith(`${collectionPath}/`))
          .map((path) => path.slice(collectionPath.length + 1)),
      get: async (path: string) => sharedCloudDocs.get(path) ?? null,
      remove: async (path: string) => {
        sharedCloudDocs.delete(path);
      },
    },
    identity: { principalId: async () => "user-1" },
  }),
}));
import { openDeviceDb } from "../../src/host/device-db.js";
import { createBaseContext } from "../../src/host/base-context.js";
import { createBrowserHost } from "../../src/host/browser-host.js";

const ORIGIN = "https://herbarium.test";

const offlineAi: AiPort = {
  call: async () =>
    err(
      makeError({
        class: "upstream_unavailable",
        code: "module.unavailable",
        userMessage: "The cloud is not reachable.",
        operatorDetail: "browser-host test: no model on the device double",
        retryable: true,
      }),
    ),
  tool: async () =>
    err(
      makeError({
        class: "validation",
        code: "ai.no_tools",
        userMessage: "This product does not use tools.",
        operatorDetail: "browser-host test: no tools",
        retryable: false,
      }),
    ),
};

describe("herbarium browser host", () => {
  it("workspace.start_day_log then workspace.list_day_logs round-trip on the device with no fetch call", async () => {
    const store = await openDeviceDb(indexedDB, "herbarium-test-browser-local");
    try {
      const fetched: { url: string; body: unknown }[] = [];
      const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
        fetched.push({ url: String(url), body: JSON.parse(String(init?.body)) });
        return Response.json({ status: "ok", value: null });
      }) as typeof fetch;
      const host = createBrowserHost({
        base: createBaseContext({
          tenantId: "device",
          principalId: null,
          db: store.db,
          files: store.files,
          ai: offlineAi,
          config: {},
        }),
        fetcher,
        origin: ORIGIN,
      });
      const started = host.start();
      expect(started).toEqual({ status: "ok", value: { modules: 12 } });
      const client = host.client("web", workspaceContract);
      const created = await client.start_day_log({
        opId: "op-1",
        name: "morning walk",
        placeName: "meadow",
        day: "2026-11-24T09:00:00.000Z",
      });
      expect(created.status).toBe("ok");
      const listed = await client.list_day_logs({});
      expect(listed.status).toBe("ok");
      if (listed.status !== "ok") return;
      expect(listed.value.items).toHaveLength(1);
      expect(listed.value.items[0]?.label.name).toBe("morning walk");
      expect(fetched).toEqual([]);
    } finally {
      store.close();
    }
  });

  it("circle.activity_timeline called through the workspace goes to the fetcher with the documented URL and JSON body", async () => {
    const store = await openDeviceDb(indexedDB, "herbarium-test-browser-remote");
    try {
      const fetched: { url: string; body: unknown }[] = [];
      const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
        fetched.push({ url: String(url), body: JSON.parse(String(init?.body)) });
        return Response.json({ status: "ok", value: { items: [], nextCursor: "cursor-1" } });
      }) as typeof fetch;
      const host = createBrowserHost({
        base: createBaseContext({
          tenantId: "device",
          principalId: null,
          db: store.db,
          files: store.files,
          ai: offlineAi,
          config: {},
        }),
        fetcher,
        origin: ORIGIN,
      });
      const input = { specimenId: "id-1", limit: 25 };
      const answer = await host.client("workspace", circleContract).activity_timeline(input);
      expect(answer).toEqual({ status: "ok", value: { items: [], nextCursor: "cursor-1" } });
      expect(fetched).toEqual([
        { url: `${ORIGIN}/api/modules/circle/activity_timeline`, body: { input } },
      ]);
    } finally {
      store.close();
    }
  });

  it("a fetcher that throws gives module.unavailable", async () => {
    const store = await openDeviceDb(indexedDB, "herbarium-test-browser-offline");
    try {
      const fetcher = (async () => {
        throw new Error("network down");
      }) as typeof fetch;
      const host = createBrowserHost({
        base: createBaseContext({
          tenantId: "device",
          principalId: null,
          db: store.db,
          files: store.files,
          ai: offlineAi,
          config: {},
        }),
        fetcher,
        origin: ORIGIN,
      });
      const answer = await host.client("workspace", circleContract).activity_timeline({ limit: 25 });
      expect(answer.status).toBe("error");
      if (answer.status !== "error") return;
      expect(answer.error.code).toBe("module.unavailable");
      expect(answer.error.class).toBe("upstream_unavailable");
    } finally {
      store.close();
    }
  });

  it("a record travels from one device to another through the module scope", async () => {
    sharedCloudDocs.clear();
    const fetcher = (async () => Response.json({ status: "ok", value: null })) as typeof fetch;
    async function device(name: string): Promise<{
      store: Awaited<ReturnType<typeof openDeviceDb>>;
      host: ReturnType<typeof createBrowserHost>;
    }> {
      const store = await openDeviceDb(indexedDB, name);
      const host = createBrowserHost({
        base: createBaseContext({
          tenantId: "device",
          principalId: null,
          db: store.db,
          files: store.files,
          ai: offlineAi,
          config: {},
        }),
        fetcher,
        origin: ORIGIN,
      });
      expect(host.start()).toEqual({ status: "ok", value: { modules: 12 } });
      return { store, host };
    }
    const a = await device("herbarium-test-travel-a");
    try {
      const seeded = await a.store.db.insert("taxon", {
        name: "Quercus robur",
        rank: "species",
        family: "Fagaceae",
        parent_id: "",
        pack_id: "pack-1",
        status: "",
        authority: "",
        common_name: "",
        description: "",
      });
      expect(seeded.status).toBe("ok");
      if (seeded.status !== "ok") return;
      const taxonId = seeded.value.id;
      const recordsA = a.host.client("workspace", recordsContract);
      const log = await recordsA.create_day_log({
        opId: "op-travel-day",
        name: "Walk",
        day: "2026-11-24T09:00:00.000Z",
      });
      expect(log.status).toBe("ok");
      if (log.status !== "ok") return;
      const added = await recordsA.add_specimen({
        opId: "op-travel-add",
        dayLogId: log.value.dayLog.id,
        sensitive: false,
      });
      expect(added.status).toBe("ok");
      if (added.status !== "ok") return;
      const specimenId = added.value.specimen.id;
      const saved = await recordsA.save_traits({
        opId: "op-travel-traits",
        specimenId,
        traits: [{ trait: "leaf.length", value: "5", unit: "cm" }],
        provenance: {
          via: { lane: "on_device", model: "fern-v1" },
          cost: { costMicros: 5, callId: "call-1" },
          at: "2026-11-24T09:00:00.000Z",
        },
      });
      expect(saved.status).toBe("ok");
      const confirmed = await recordsA.confirm_species({
        opId: "op-travel-confirm",
        specimenId,
        taxonId,
        rank: "species",
      });
      expect(confirmed.status).toBe("ok");
      const queued = await recordsA.queue_pending_sync({ opId: "op-travel-queue", specimenId });
      expect(queued).toEqual({ status: "ok", value: { pending: 1 } });
      const synced = await a.host
        .client("web", workspaceContract)
        .sync_records({ opId: "op-travel-sync-a", limit: 25 });
      expect(synced).toEqual({
        status: "ok",
        value: { sent: 1, pending: 0, received: 0, unreadable: 0 },
      });
      expect([...sharedCloudDocs.keys()].filter((path) => path.startsWith("users/user-1/sync/"))).toHaveLength(1);
    } finally {
      a.store.close();
    }
    const b = await device("herbarium-test-travel-b");
    try {
      const synced = await b.host
        .client("web", workspaceContract)
        .sync_records({ opId: "op-travel-sync-b", limit: 25 });
      expect(synced).toEqual({
        status: "ok",
        value: { sent: 0, pending: 0, received: 1, unreadable: 0 },
      });
      const recordsB = b.host.client("workspace", recordsContract);
      const listed = await recordsB.list_records({});
      expect(listed.status).toBe("ok");
      if (listed.status !== "ok") return;
      expect(listed.value.items).toHaveLength(1);
      const item = listed.value.items[0];
      expect(item?.status.flags.lane).toBe("on_device");
      expect(item?.status.identity.name).toBe("Quercus robur");
      const detail = await recordsB.get_record({ specimenId: String(item?.id) });
      expect(detail.status).toBe("ok");
      if (detail.status !== "ok") return;
      expect(detail.value.detail.head.status.identity.name).toBe("Quercus robur");
      expect(detail.value.detail.body.traits).toEqual([{ trait: "leaf.length", value: "5", unit: "cm" }]);
      const deleted = await recordsB.delete_records({ opId: "op-travel-delete-b" });
      expect(deleted.status).toBe("ok");
      expect(sharedCloudDocs.size).toBe(0);
    } finally {
      b.store.close();
    }
  });

  it("the host reports 12 modules when started", async () => {
    const store = await openDeviceDb(indexedDB, "herbarium-test-browser-start");
    try {
      const host = createBrowserHost({
        base: createBaseContext({
          tenantId: "device",
          principalId: null,
          db: store.db as DbPort,
          files: store.files as FilesPort,
          ai: offlineAi,
          config: {},
        }),
        fetcher: (async () => Response.json({ status: "ok", value: null })) as typeof fetch,
        origin: ORIGIN,
      });
      expect(host.start()).toEqual({ status: "ok", value: { modules: 12 } });
    } finally {
      store.close();
    }
  });
});
