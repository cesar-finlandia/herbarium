// @vitest-environment jsdom
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
// The marketing header is not drawn on /dashboard routes: the app shell there carries
// the product navigation, the theme toggle and the sign-out (DP-UI-DASHBOARD, ruling C-025).
// Public pages keep the header unchanged. Rendered with react-dom (no new test dependency).
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Header } from "./Header";

const pathname = vi.hoisted(() => ({ value: "/" }));

vi.mock("next/navigation", () => ({
  usePathname: () => pathname.value,
}));

vi.mock("@fp/product-shell", async (importOriginal) => {
  const original = await importOriginal<typeof import("@fp/product-shell")>();
  return {
    ...original,
    httpAuth: () => ({
      getSession: async () => null,
      signOut: async () => {},
    }),
  };
});

afterEach(() => {
  document.body.innerHTML = "";
});

async function renderHeader(): Promise<{ host: HTMLElement; root: ReturnType<typeof createRoot> }> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(<Header brandName="Herbarium" />);
  });
  return { host, root };
}

describe("herbarium marketing header", () => {
  it("is not drawn on the dashboard home", async () => {
    pathname.value = "/dashboard";
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(<Header brandName="Herbarium" />);
    });
    expect(host.querySelector("header")).toBeNull();
    expect(host.textContent ?? "").toBe("");
    await act(async () => {
      root.unmount();
    });
  });

  it("is not drawn on dashboard sub-routes", async () => {
    pathname.value = "/dashboard/records";
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(<Header brandName="Herbarium" />);
    });
    expect(host.querySelector("header")).toBeNull();
    await act(async () => {
      root.unmount();
    });
  });

  it("is drawn on public pages", async () => {
    pathname.value = "/";
    const { host, root } = await renderHeader();
    const header = host.querySelector("header");
    expect(header).not.toBeNull();
    expect(header?.textContent ?? "").toContain("About");
    expect(header?.querySelector('a[href="/login"]')).not.toBeNull();
    await act(async () => {
      root.unmount();
    });
  });

  it("maps the kit accent to the brand accent on public pages", async () => {
    pathname.value = "/";
    const landing = await renderHeader();
    expect(landing.host.querySelector("style")?.textContent ?? "").toContain("--k-accent:var(--primary)");
    await act(async () => {
      landing.root.unmount();
    });
    pathname.value = "/dashboard";
    const dash = await renderHeader();
    expect(dash.host.querySelector("style")).toBeNull();
    await act(async () => {
      dash.root.unmount();
    });
  });

  it("declares the landing page bare and only the landing page", async () => {
    pathname.value = "/";
    const landing = await renderHeader();
    expect(landing.host.querySelector("span[data-bare-page]")).not.toBeNull();
    await act(async () => {
      landing.root.unmount();
    });
    pathname.value = "/about";
    const about = await renderHeader();
    expect(about.host.querySelector("header")).not.toBeNull();
    expect(about.host.querySelector("span[data-bare-page]")).toBeNull();
    await act(async () => {
      about.root.unmount();
    });
    pathname.value = "/dashboard";
    const dash = await renderHeader();
    expect(dash.host.querySelector("span[data-bare-page]")).toBeNull();
    await act(async () => {
      dash.root.unmount();
    });
  });
});
