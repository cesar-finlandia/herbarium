// @vitest-environment jsdom
import "fake-indexeddb/auto";
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ModuleHost } from "@fp/contract";
import { ok } from "@fp/kernel";
import { LinksHandler, acceptCircleInvitation, routeForLink } from "./links.js";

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

type Handler = (data: unknown) => void;

function appGlobal(launchUrl: string | null): { globalObject: object; fire(path: string): void } {
  const listeners = new Map<string, Handler>();
  const plugin = {
    getLaunchUrl: async () => (launchUrl === null ? null : { url: launchUrl }),
    addListener: (event: string, handler: Handler) => {
      listeners.set(event, handler);
      return { remove: () => void listeners.delete(event) };
    },
  };
  const globalObject = {
    Capacitor: {
      isNativePlatform: () => true,
      getPlatform: () => "android",
      Plugins: { App: plugin },
    },
  };
  return {
    globalObject,
    fire: (path: string) =>
      listeners.get("appUrlOpen")?.({ url: `https://herbarium.example.org${path}` }),
  };
}

describe("deep-link capability", () => {
  it("opens a sign-in link on its route inside the app", async () => {
    const onRoute = vi.fn();
    const app = appGlobal(null);
    show(
      <LinksHandler
        inApp={true}
        onRoute={onRoute}
        globalObject={app.globalObject as never}
      />,
    );
    await act(async () => {
      app.fire("/signin/verify/abc");
    });
    expect(onRoute).toHaveBeenCalledWith("/signin/verify/abc");
  });

  it("opens an invitation link on the circle route", () => {
    expect(routeForLink("/dashboard/circle?invite=inv-1")).toBe("/dashboard/circle?invite=inv-1");
  });

  it("ignores a path outside the declared prefixes", async () => {
    const onRoute = vi.fn();
    const app = appGlobal(null);
    show(
      <LinksHandler inApp={true} onRoute={onRoute} globalObject={app.globalObject as never} />,
    );
    await act(async () => {
      app.fire("/pricing");
    });
    expect(routeForLink("/pricing")).toBeNull();
    expect(onRoute).not.toHaveBeenCalled();
  });

  it("accepts the invitation with one manage_circle call", async () => {
    const manage_circle = vi.fn(async () => ok({ members: [{ id: "m-1" }], sensitiveWithheld: 0 }));
    const host = { client: () => ({ manage_circle }) } as unknown as ModuleHost;
    const done = await acceptCircleInvitation(host, {
      opId: "op-2",
      dayLogId: "day-1",
      invitationId: "inv-1",
    });
    expect(manage_circle).toHaveBeenCalledTimes(1);
    expect(manage_circle).toHaveBeenCalledWith({
      opId: "op-2",
      dayLogId: "day-1",
      action: "accept",
      invitationId: "inv-1",
    });
    expect(done).toEqual({ members: 1 });
  });
});
