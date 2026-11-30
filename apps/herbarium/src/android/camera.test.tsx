// @vitest-environment jsdom
import "fake-indexeddb/auto";
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ModuleHost } from "@fp/contract";
import { ok } from "@fp/kernel";
import { CameraCapture, submitAppPhoto } from "./camera.js";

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

describe("camera capability", () => {
  it("renders nothing outside the app and the web capture is unchanged", () => {
    const host = show(<CameraCapture inApp={false} onPhoto={() => {}} />);
    expect(host.textContent).toBe("");
  });

  it("asks with the rationale and one Allow button", () => {
    const onRequestPermission = vi.fn();
    const host = show(
      <CameraCapture inApp={true} permission="needs" onPhoto={() => {}} onRequestPermission={onRequestPermission} />,
    );
    expect(host.textContent).toContain("The camera photographs the specimen you want to identify.");
    const allow = host.querySelector("button");
    expect(allow?.textContent).toBe("Allow");
    act(() => {
      allow?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(onRequestPermission).toHaveBeenCalledTimes(1);
  });

  it("refuses with the literal explanation", () => {
    const host = show(<CameraCapture inApp={true} permission="refused" onPhoto={() => {}} />);
    expect(host.textContent).toContain(
      "Photographs cannot be taken. Turn it on in the system settings of this app.",
    );
  });

  it("hands each taken photograph to the capture screen", async () => {
    const onPhoto = vi.fn();
    const bytes = new Uint8Array([1, 2, 3]);
    const host = show(
      <CameraCapture
        inApp={true}
        permission="ready"
        onPhoto={onPhoto}
        takePhoto={async () => ({ bytes, width: 100, height: 80 })}
      />,
    );
    const take = host.querySelector("button");
    expect(take?.textContent).toBe("Take photograph");
    await act(async () => {
      take?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(onPhoto).toHaveBeenCalledTimes(1);
    expect(onPhoto).toHaveBeenCalledWith({ bytes, width: 100, height: 80 });
  });

  it("converts one photograph to one capture_specimen call", async () => {
    const capture_specimen = vi.fn(async () => ok({ specimen: { id: "specimen-1" }, withheld: false }));
    const host = { client: () => ({ capture_specimen }) } as unknown as ModuleHost;
    const bytes = new Uint8Array([9]);
    const done = await submitAppPhoto(host, {
      opId: "op-1",
      dayLogId: "day-1",
      photo: { bytes, width: 64, height: 48 },
      sensitive: false,
    });
    expect(capture_specimen).toHaveBeenCalledTimes(1);
    expect(done).toEqual({ specimenId: "specimen-1", withheld: false });
  });
});
