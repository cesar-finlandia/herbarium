// @vitest-environment jsdom
// covers: CORE-26
// products/herbarium/test/onboarding-store.test.ts: progress saved per account and person on the device
// (DP-ONBOARDING, WU-ONBOARDING-02). Uses the real window.localStorage as the device storage.
import { beforeEach, describe, expect, it } from "vitest";
import type { OnboardingState } from "@fp/onboarding";
import { deviceStore } from "../src/onboarding-store.js";
import type { StorageLike } from "../src/onboarding-store.js";

interface TestStorage extends StorageLike {
  clear(): void;
}

function testStorage(): TestStorage {
  const holder = globalThis as unknown as { localStorage?: TestStorage };
  if (holder.localStorage === undefined) throw new Error("jsdom localStorage is not available");
  return holder.localStorage;
}

function state(version: number): OnboardingState {
  return {
    tenantId: "t-store",
    principalId: "p-store",
    definitionId: "first-outing",
    done: [],
    skipped: [],
    dismissedAt: null,
    finishedAt: null,
    createdAt: "2026-11-24T09:00:00.000Z",
    updatedAt: "2026-11-24T09:00:00.000Z",
    version,
  };
}

const KEY = "herbarium.onboarding.t-store.p-store.first-outing";

beforeEach(() => {
  testStorage().clear();
});

describe("deviceStore", () => {
  it("get of an absent key is ok(null)", async () => {
    const got = await deviceStore(testStorage()).get("t-store", "p-store", "first-outing");
    expect(got.status).toBe("ok");
    if (got.status !== "ok") throw new Error("expected ok");
    expect(got.value).toBeNull();
  });

  it("a saved state is read back equal", async () => {
    const store = deviceStore(testStorage());
    const saved = await store.save(state(1), null);
    expect(saved.status).toBe("ok");
    const got = await store.get("t-store", "p-store", "first-outing");
    expect(got.status).toBe("ok");
    if (got.status !== "ok") throw new Error("expected ok");
    expect(got.value).toEqual(state(1));
  });

  it("a save with a wrong expectedVersion is onboarding.conflict", async () => {
    const store = deviceStore(testStorage());
    const first = await store.save(state(1), null);
    expect(first.status).toBe("ok");
    const second = await store.save({ ...state(1), done: ["add-a-key"] }, 2);
    expect(second.status).toBe("error");
    if (second.status !== "error") throw new Error("expected error");
    expect(second.error.class).toBe("conflict");
    expect(second.error.code).toBe("onboarding.conflict");
  });

  it("a save with expectedVersion null on an existing item is onboarding.conflict", async () => {
    const store = deviceStore(testStorage());
    const first = await store.save(state(1), null);
    expect(first.status).toBe("ok");
    const second = await store.save(state(1), null);
    expect(second.status).toBe("error");
    if (second.status !== "error") throw new Error("expected error");
    expect(second.error.class).toBe("conflict");
    expect(second.error.code).toBe("onboarding.conflict");
  });

  it("a stored text that is not JSON gives onboarding.store_corrupt", async () => {
    testStorage().setItem(KEY, "{not json");
    const got = await deviceStore(testStorage()).get("t-store", "p-store", "first-outing");
    expect(got.status).toBe("error");
    if (got.status !== "error") throw new Error("expected error");
    expect(got.error.class).toBe("internal");
    expect(got.error.code).toBe("onboarding.store_corrupt");
  });
});
