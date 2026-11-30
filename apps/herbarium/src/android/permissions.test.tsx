// @vitest-environment jsdom
import "fake-indexeddb/auto";
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CameraCapture } from "./camera.js";
import { OfflineSync, OFFLINE_REFUSED } from "./offline.js";
import { ModelStatus, MODEL_REFUSED } from "./model.js";
import { PermissionState, PERMISSION_BLOCKED_LINE } from "./permissions.js";

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

function show(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  act(() => {
    createRoot(host).render(node);
  });
  return host;
}

describe("permission states and the console", () => {
  it("renders every capability in the refused state with its literal explanation", () => {
    const host = show(
      <div>
        <CameraCapture inApp={true} permission="refused" onPhoto={() => {}} />
        <OfflineSync inApp={true} permission="refused" />
        <ModelStatus inApp={true} permission="refused" />
      </div>,
    );
    expect(host.textContent).toContain(
      "Photographs cannot be taken. Turn it on in the system settings of this app.",
    );
    expect(host.textContent).toContain(OFFLINE_REFUSED);
    expect(host.textContent).toContain(MODEL_REFUSED);
  });

  it("fails on any console.error inside the app's web view", () => {
    const errors: unknown[][] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      errors.push(args);
    });
    show(
      <div>
        <CameraCapture inApp={true} permission="refused" onPhoto={() => {}} />
        <OfflineSync inApp={true} permission="refused" />
        <ModelStatus inApp={true} permission="refused" />
        <PermissionState what="Photographs cannot be taken" blocked={true} />
      </div>,
    );
    expect(spy).not.toHaveBeenCalled();
    expect(errors).toEqual([]);
  });

  it("leaves the app usable when a permission is blocked", () => {
    const host = show(
      <PermissionState what="Photographs cannot be taken" blocked={true}>
        <button type="button">Keep browsing</button>
      </PermissionState>,
    );
    expect(host.textContent).toContain(
      "Photographs cannot be taken. Turn it on in the system settings of this app.",
    );
    expect(host.textContent).toContain(PERMISSION_BLOCKED_LINE);
    expect(host.querySelector("button")?.textContent).toBe("Keep browsing");
  });
});
