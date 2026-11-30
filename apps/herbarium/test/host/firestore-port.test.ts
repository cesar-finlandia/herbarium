// Firestore port of herbarium: the identity is the platform session's custom token and a
// write counts only after the server accepts it. Run from the repository root:
// pnpm product verify vitest apps/herbarium/test/host/firestore-port.test.ts --expect 6
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase/auth", () => ({
  getAuth: vi.fn(),
  signInWithCustomToken: vi.fn(),
}));

vi.mock("firebase/firestore", () => ({
  collection: vi.fn(),
  deleteDoc: vi.fn(),
  doc: vi.fn(),
  getDocFromServer: vi.fn(),
  getDocsFromServer: vi.fn(),
  getFirestore: vi.fn(),
  setDoc: vi.fn(),
}));

import type { FirebaseApp } from "firebase/app";
import type { Auth } from "firebase/auth";
import { getAuth, signInWithCustomToken } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocsFromServer,
  getFirestore,
  setDoc,
} from "firebase/firestore";
import { createFirestoreSync, SYNC_TIMEOUT_MS } from "../../src/host/firestore-port.js";
import { SyncNotConfigured } from "../../src/host/sync-store.js";

const APP = { name: "test-app" } as unknown as FirebaseApp;

function signedOutAuth(): Auth {
  return { currentUser: null } as unknown as Auth;
}

function signedInAuth(uid: string): Auth {
  return { currentUser: { uid } } as unknown as Auth;
}

function testDeps(overrides: {
  app?: () => FirebaseApp | null;
  fetcher?: typeof fetch;
  online?: () => boolean;
} = {}): { app: () => FirebaseApp | null; fetcher: typeof fetch; online: () => boolean } {
  return {
    app: () => APP,
    fetcher: (async () => Response.json({ token: "custom-token" })) as typeof fetch,
    online: () => true,
    ...overrides,
  };
}

afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe("herbarium firestore port", () => {
  it("a signed-in app reuses its user", async () => {
    const auth = signedInAuth("u-1");
    vi.mocked(getAuth).mockReturnValue(auth);
    const fetcher = vi.fn(async () => Response.json({ token: "custom-token" }));
    const { identity } = createFirestoreSync(testDeps({ fetcher: fetcher as typeof fetch }));
    await expect(identity.principalId()).resolves.toBe("u-1");
    expect(vi.mocked(getAuth)).toHaveBeenCalledWith(APP);
    expect(fetcher).not.toHaveBeenCalled();
    expect(vi.mocked(signInWithCustomToken)).not.toHaveBeenCalled();
  });

  it("a 200 token signs in once", async () => {
    const auth = signedOutAuth();
    vi.mocked(getAuth).mockReturnValue(auth);
    const fetcher = vi.fn(async () => Response.json({ token: "custom-token" }));
    vi.mocked(signInWithCustomToken).mockResolvedValue({
      user: { uid: "u-2" },
    } as unknown as Awaited<ReturnType<typeof signInWithCustomToken>>);
    const { identity } = createFirestoreSync(testDeps({ fetcher: fetcher as typeof fetch }));
    await expect(identity.principalId()).resolves.toBe("u-2");
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0] as [unknown, RequestInit | undefined];
    expect(url).toBe("/api/firebase-token");
    expect(init).toMatchObject({ method: "POST", credentials: "include" });
    expect(vi.mocked(signInWithCustomToken)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(signInWithCustomToken)).toHaveBeenCalledWith(auth, "custom-token");
  });

  it("401 is signed out and 503 is not configured", async () => {
    vi.mocked(getAuth).mockReturnValue(signedOutAuth());
    const denied = createFirestoreSync(
      testDeps({ fetcher: (async () => Response.json({}, { status: 401 })) as typeof fetch }),
    );
    await expect(denied.identity.principalId()).resolves.toBeNull();
    const unconfigured = createFirestoreSync(
      testDeps({ fetcher: (async () => Response.json({}, { status: 503 })) as typeof fetch }),
    );
    await expect(unconfigured.identity.principalId()).rejects.toBeInstanceOf(SyncNotConfigured);
    expect(vi.mocked(signInWithCustomToken)).not.toHaveBeenCalled();
  });

  it("offline throws before any Firestore call", async () => {
    const { port } = createFirestoreSync(testDeps({ online: () => false }));
    await expect(port.put("users/u/sync/a-1", "{}")).rejects.toThrow("sync.offline");
    await expect(port.list("users/u/sync")).rejects.toThrow("sync.offline");
    await expect(port.get("users/u/sync/a-1")).rejects.toThrow("sync.offline");
    await expect(port.remove("users/u/sync/a-1")).rejects.toThrow("sync.offline");
    expect(vi.mocked(getFirestore)).not.toHaveBeenCalled();
    expect(vi.mocked(collection)).not.toHaveBeenCalled();
    expect(vi.mocked(doc)).not.toHaveBeenCalled();
    expect(vi.mocked(setDoc)).not.toHaveBeenCalled();
    expect(vi.mocked(getDocsFromServer)).not.toHaveBeenCalled();
    expect(vi.mocked(getDocFromServer)).not.toHaveBeenCalled();
    expect(vi.mocked(deleteDoc)).not.toHaveBeenCalled();
  });

  it("a write that never resolves times out", async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(setDoc).mockReturnValue(new Promise(() => {}));
      const { port } = createFirestoreSync(testDeps());
      const pending = expect(port.put("users/u/sync/a-1", "{}")).rejects.toThrow("sync.timeout");
      await vi.advanceTimersByTimeAsync(SYNC_TIMEOUT_MS);
      await pending;
    } finally {
      vi.useRealTimers();
    }
  });

  it("get returns null for a missing document", async () => {
    vi.mocked(getDocFromServer)
      .mockResolvedValueOnce({ exists: () => false } as unknown as Awaited<
        ReturnType<typeof getDocFromServer>
      >)
      .mockResolvedValueOnce({
        exists: () => true,
        data: () => ({ json: '{"revision":3}' }),
      } as unknown as Awaited<ReturnType<typeof getDocFromServer>>);
    const { port } = createFirestoreSync(testDeps());
    await expect(port.get("users/u/sync/nope-9")).resolves.toBeNull();
    await expect(port.get("users/u/sync/s-1-3")).resolves.toBe('{"revision":3}');
  });
});
