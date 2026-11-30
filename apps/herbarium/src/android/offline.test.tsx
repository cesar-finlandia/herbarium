// @vitest-environment jsdom
import "fake-indexeddb/auto";
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ModuleHost } from "@fp/contract";
import { ok } from "@fp/kernel";
import { OfflineSync, syncPendingRecords } from "./offline.js";

afterEach(() => {
  document.body.innerHTML = "";
});

function show(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  act(() => {
    createRoot(host).render(node);
  });
  return host;
}

describe("offline-sync capability", () => {
  it("renders nothing outside the app", () => {
    const host = show(<OfflineSync inApp={false} pending={3} />);
    expect(host.textContent).toBe("");
  });

  it("says everything is synced when the queue is empty", () => {
    const host = show(<OfflineSync inApp={true} pending={0} />);
    expect(host.textContent).toContain("Everything is synced.");
  });

  it("shows the pending count in order", () => {
    const host = show(<OfflineSync inApp={true} pending={3} />);
    expect(host.textContent).toContain("3 items wait to sync.");
  });

  it("keeps the items queued with the literal line when the upload fails", () => {
    const host = show(<OfflineSync inApp={true} pending={2} syncFailed={true} />);
    expect(host.textContent).toContain("Records will sync when the cloud store is reachable.");
  });

  it("sends the queue once with limit 25 when the network returns", async () => {
    const sync_records = vi.fn(async () => ok({ sent: 2, pending: 0, received: 0, unreadable: 0 }));
    const host = { client: () => ({ sync_records }) } as unknown as ModuleHost;
    const done = await syncPendingRecords(host, "op-9");
    expect(sync_records).toHaveBeenCalledTimes(1);
    expect(sync_records).toHaveBeenCalledWith({ opId: "op-9", limit: 25 });
    expect(done).toEqual({ sent: 2, pending: 0 });
  });
});
