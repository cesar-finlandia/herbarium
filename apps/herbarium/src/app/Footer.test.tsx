// @vitest-environment jsdom
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
// The marketing footer is not drawn on /dashboard routes, where the app shell carries the
// product navigation (DP-UI-DASHBOARD, ruling on C-026). Public pages keep it unchanged.
// Rendered with react-dom (no new test dependency).
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Footer } from "./Footer";

const pathname = vi.hoisted(() => ({ value: "/" }));

vi.mock("next/navigation", () => ({
  usePathname: () => pathname.value,
}));

afterEach(() => {
  document.body.innerHTML = "";
});

async function renderFooter(): Promise<{ host: HTMLElement; root: ReturnType<typeof createRoot> }> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(<Footer />);
  });
  return { host, root };
}

describe("herbarium marketing footer", () => {
  it("is not drawn on the dashboard home", async () => {
    pathname.value = "/dashboard";
    const { host, root } = await renderFooter();
    expect(host.querySelector("footer")).toBeNull();
    expect(host.textContent ?? "").toBe("");
    await act(async () => {
      root.unmount();
    });
  });

  it("is not drawn on dashboard sub-routes", async () => {
    pathname.value = "/dashboard/records";
    const { host, root } = await renderFooter();
    expect(host.querySelector("footer")).toBeNull();
    await act(async () => {
      root.unmount();
    });
  });

  it("is drawn on public pages", async () => {
    pathname.value = "/";
    const { host, root } = await renderFooter();
    const footer = host.querySelector('footer nav[aria-label="Footer"]');
    expect(footer).not.toBeNull();
    expect(footer?.textContent ?? "").toContain("About");
    await act(async () => {
      root.unmount();
    });
  });
});
