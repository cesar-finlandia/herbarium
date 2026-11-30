// @vitest-environment jsdom
import "fake-indexeddb/auto";
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { AndroidProvider, isAndroidApp, isInApp, useAndroid } from "./provider.js";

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

function Probe(): React.JSX.Element {
  const inApp = useAndroid();
  return <p>{inApp ? "in the app" : "in the browser"}</p>;
}

describe("android provider", () => {
  it("renders the web unchanged outside the app", () => {
    const host = show(
      <AndroidProvider inApp={false}>
        <p>field guide</p>
      </AndroidProvider>,
    );
    expect(host.textContent).toContain("field guide");
  });

  it("reports the browser outside the app", () => {
    const host = show(
      <AndroidProvider inApp={false}>
        <Probe />
      </AndroidProvider>,
    );
    expect(host.textContent).toContain("in the browser");
  });

  it("exposes the bridge inside the app", () => {
    expect(typeof isInApp).toBe("function");
    const host = show(
      <AndroidProvider inApp={true}>
        <Probe />
      </AndroidProvider>,
    );
    expect(host.textContent).toContain("in the app");
  });

  it("detects the browser on this machine", () => {
    expect(isAndroidApp()).toBe(false);
  });
});
