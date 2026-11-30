// @vitest-environment jsdom
import "fake-indexeddb/auto";
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MODEL_BUSY, MODEL_REFUSED, ModelStatus, selectModelSdk } from "./model.js";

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

describe("hybrid-inference capability", () => {
  it("says the app is needed outside the app", () => {
    const host = show(<ModelStatus inApp={false} />);
    expect(host.textContent).toContain("This works in the Herbarium app.");
  });

  it("asks with the rationale and one Allow button", () => {
    const onRequestPermission = vi.fn();
    const host = show(
      <ModelStatus inApp={true} permission="needs" onRequestPermission={onRequestPermission} />,
    );
    expect(host.textContent).toContain("The app identifies specimens on this phone when you allow it.");
    const allow = host.querySelector("button");
    expect(allow?.textContent).toBe("Allow");
    act(() => {
      allow?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(onRequestPermission).toHaveBeenCalledTimes(1);
  });

  it("refuses with the literal explanation", () => {
    const host = show(<ModelStatus inApp={true} permission="refused" />);
    expect(host.textContent).toContain(
      "The on-device model cannot run on this phone. Calls use the cloud when you allow it.",
    );
  });

  it("says the phone is busy on a busy or quota answer", () => {
    const busy = show(<ModelStatus inApp={true} permission="ready" failure="busy" />);
    expect(busy.textContent).toContain("The phone is busy. Try again in a moment.");
    const quota = show(<ModelStatus inApp={true} permission="ready" failure="quota" />);
    expect(quota.textContent).toContain(MODEL_BUSY);
  });

  it("takes the Android SDK in the app and the Firebase SDK outside it", async () => {
    const firebase = { availability: async () => "unavailable" } as never;
    const kept = selectModelSdk({ firebaseSdk: firebase, hybrid: null });
    expect(kept).toBe(firebase);
    const hybrid = {
      status: async () => "available",
      download: async () => true,
      generate: async () => ({ ok: true, answer: { text: "oak", inferenceSource: "ON_DEVICE", inputTokens: null, outputTokens: null } }),
    } as never;
    const android = selectModelSdk({ firebaseSdk: firebase, hybrid });
    expect(android).not.toBe(firebase);
    expect(await android.availability()).toBe("available");
  });

  it("shows the download of the model with its progress in the readiness list", () => {
    const host = show(
      <ModelStatus inApp={true} permission="ready" status="downloading" progressBytes={42} />,
    );
    expect(host.textContent).toContain("downloading");
    expect(host.textContent).toContain("42");
    expect(host.textContent).not.toContain(MODEL_REFUSED);
  });
});
