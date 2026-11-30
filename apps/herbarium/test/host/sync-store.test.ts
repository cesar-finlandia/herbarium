// Cloud store of herbarium: sync documents reach the signed-in person's own path and
// nowhere else. Run from the repository root:
// pnpm product verify vitest apps/herbarium/test/host/sync-store.test.ts --expect 10
import { describe, expect, it } from "vitest";
import { createSyncStore, SyncNotConfigured } from "../../src/host/sync-store.js";
import type { SyncIdentity, SyncStorePort } from "../../src/host/sync-store.js";

function recording(): SyncStorePort & {
  calls: { path: string; json: string }[];
  lists: string[];
  gets: string[];
  removes: string[];
  documents: Map<string, string>;
} {
  const state = {
    calls: [] as { path: string; json: string }[],
    lists: [] as string[],
    gets: [] as string[],
    removes: [] as string[],
    documents: new Map<string, string>(),
  };
  return {
    ...state,
    put: async (path, json) => {
      state.calls.push({ path, json });
      state.documents.set(path, json);
    },
    list: async (collectionPath) => {
      state.lists.push(collectionPath);
      const prefix = `${collectionPath}/`;
      return [...state.documents.keys()]
        .filter((path) => path.startsWith(prefix))
        .map((path) => path.slice(prefix.length));
    },
    get: async (path) => {
      state.gets.push(path);
      return state.documents.get(path) ?? null;
    },
    remove: async (path) => {
      state.removes.push(path);
      state.documents.delete(path);
    },
  };
}

function identity(uid: string | null): SyncIdentity {
  return { principalId: async () => uid };
}

const META = { contentType: "application/json", retentionClass: "standard_1y" as const };

describe("herbarium cloud store", () => {
  it("the key sync/s-1/3.json becomes the path users/p-1/sync/s-1-3", async () => {
    const port = recording();
    const put = createSyncStore(port, identity("p-1")).put;
    const answer = await put("sync/s-1/3.json", new TextEncoder().encode("{}"), META);
    expect(answer.status).toBe("ok");
    expect(port.calls).toEqual([{ path: "users/p-1/sync/s-1-3", json: "{}" }]);
  });

  it("a key outside sync/ is refused", async () => {
    const port = recording();
    const put = createSyncStore(port, identity("p-1")).put;
    const answer = await put("photos/a.jpg", new Uint8Array([1]), {
      contentType: "image/jpeg",
      retentionClass: "standard_1y",
    });
    expect(answer.status).toBe("error");
    expect(port.calls).toEqual([]);
  });

  it("a call without a principal is store.signed_out", async () => {
    const port = recording();
    const put = createSyncStore(port, identity(null)).put;
    const answer = await put("sync/s-1/3.json", new TextEncoder().encode("{}"), META);
    expect(answer.status).toBe("error");
    if (answer.status !== "error") return;
    expect(answer.error.code).toBe("store.signed_out");
    expect(answer.error.class).toBe("authorization");
    expect(port.calls).toEqual([]);
  });

  it("the JSON text is passed as it is", async () => {
    const port = recording();
    const put = createSyncStore(port, identity("p-9")).put;
    const json = '{"revision":3,"note":"café 🌿"}';
    await put("sync/s-2/3.json", new TextEncoder().encode(json), META);
    expect(port.calls).toEqual([{ path: "users/p-9/sync/s-2-3", json }]);
  });

  it("list maps document ids back to sync keys", async () => {
    const port = recording();
    const store = createSyncStore(port, identity("p-1"));
    const first = await store.put("sync/s-1/3.json", new TextEncoder().encode("{}"), META);
    expect(first.status).toBe("ok");
    const listed = await store.list("sync/");
    expect(listed.status).toBe("ok");
    if (listed.status !== "ok") return;
    expect(listed.value).toHaveLength(1);
    expect(listed.value[0]?.key).toBe("sync/s-1/3.json");
    expect(listed.value[0]?.artifactId).toBe("users/p-1/sync/s-1-3");
    expect(listed.value[0]?.sizeBytes).toBe(0);
    expect(listed.value[0]?.checksumSha256).toBe("");
    const other = await store.list("photos/");
    expect(other.status).toBe("error");
    if (other.status !== "error") return;
    expect(other.error.code).toBe("sync.outside_sync");
  });

  it("get of a missing document is store.file_missing", async () => {
    const port = recording();
    const store = createSyncStore(port, identity("p-1"));
    const written = await store.put("sync/s-1/3.json", new TextEncoder().encode('{"a":1}'), META);
    expect(written.status).toBe("ok");
    if (written.status !== "ok") return;
    const found = await store.get(written.value.artifactId);
    expect(found.status).toBe("ok");
    if (found.status !== "ok") return;
    expect(new TextDecoder().decode(found.value)).toBe('{"a":1}');
    const missing = await store.get("users/p-1/sync/nope-9");
    expect(missing.status).toBe("error");
    if (missing.status !== "error") return;
    expect(missing.error.code).toBe("store.file_missing");
    expect(missing.error.class).toBe("not_found");
  });

  it("remove deletes the document path", async () => {
    const port = recording();
    const store = createSyncStore(port, identity("p-1"));
    const written = await store.put("sync/s-1/3.json", new TextEncoder().encode("{}"), META);
    expect(written.status).toBe("ok");
    if (written.status !== "ok") return;
    const removed = await store.remove(written.value.artifactId);
    expect(removed).toEqual({ status: "ok", value: { removed: true } });
    expect(port.removes).toEqual(["users/p-1/sync/s-1-3"]);
    const gone = await store.get(written.value.artifactId);
    expect(gone.status).toBe("error");
  });

  it("signed out is store.signed_out", async () => {
    const port = recording();
    const store = createSyncStore(port, identity(null));
    const listed = await store.list("sync/");
    expect(listed.status).toBe("error");
    if (listed.status !== "error") return;
    expect(listed.error.code).toBe("store.signed_out");
    expect(listed.error.class).toBe("authorization");
    const gotten = await store.get("users/p-1/sync/s-1-3");
    expect(gotten.status).toBe("error");
    if (gotten.status !== "error") return;
    expect(gotten.error.code).toBe("store.signed_out");
    const removed = await store.remove("users/p-1/sync/s-1-3");
    expect(removed.status).toBe("error");
    if (removed.status !== "error") return;
    expect(removed.error.code).toBe("store.signed_out");
    expect(port.lists).toEqual([]);
    expect(port.gets).toEqual([]);
    expect(port.removes).toEqual([]);
  });

  it("an unconfigured cloud refuses list and put as store.not_configured", async () => {
    const failing: SyncStorePort = {
      put: async () => {
        throw new SyncNotConfigured("no app");
      },
      list: async () => {
        throw new SyncNotConfigured("no app");
      },
      get: async () => {
        throw new SyncNotConfigured("no app");
      },
      remove: async () => {
        throw new SyncNotConfigured("no app");
      },
    };
    const store = createSyncStore(failing, identity("p-1"));
    const listed = await store.list("sync/");
    expect(listed.status).toBe("error");
    if (listed.status !== "error") return;
    expect(listed.error.code).toBe("store.not_configured");
    expect(listed.error.class).toBe("upstream_unavailable");
    const written = await store.put("sync/s-1/3.json", new TextEncoder().encode("{}"), META);
    expect(written.status).toBe("error");
    if (written.status !== "error") return;
    expect(written.error.code).toBe("store.not_configured");
    expect(written.error.class).toBe("upstream_unavailable");
  });

  it("a port failure is store.unavailable", async () => {
    const failing: SyncStorePort = {
      put: async () => {
        throw new Error("boom");
      },
      list: async () => {
        throw new Error("boom");
      },
      get: async () => null,
      remove: async () => {},
    };
    const store = createSyncStore(failing, identity("p-1"));
    const written = await store.put("sync/s-1/3.json", new TextEncoder().encode("{}"), META);
    expect(written.status).toBe("error");
    if (written.status !== "error") return;
    expect(written.error.code).toBe("store.unavailable");
    expect(written.error.class).toBe("upstream_unavailable");
    const listed = await store.list("sync/");
    expect(listed.status).toBe("error");
    if (listed.status !== "error") return;
    expect(listed.error.code).toBe("store.unavailable");
  });
});
