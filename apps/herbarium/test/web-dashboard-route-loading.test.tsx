// Dashboard catch-all route: navigation never shows two h1 and never shows the
// previous page under the new address. The guide host injects an automatic h1
// whenever it sees a main without one and removes it a frame after the page's
// own h1 mounts; a paint without an h1 (the old null paint, or the stale page
// of the previous route) opens a window where a strict reader meets both.
// (The route file uses JSX without importing React, which Vitest transforms
// with the classic runtime, so the test hands it the React binding through
// the global scope before loading it. The route reads its params with `use`;
// the test passes thenables React has already fulfilled, which is what the
// component sees after hydration. The route chunk loads stay genuinely
// deferred so the loading paints are real.)
// Run from the repository root:
// pnpm product verify vitest apps/herbarium/test/web-dashboard-route-loading.test.tsx --expect 3
/** @vitest-environment jsdom */
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { PageGuideHost } from "@fp/ui/craft";
import type { PageGuide } from "@fp/ui/craft";

(globalThis as { React?: typeof React }).React = React;

type CatchAll = (props: { params: Promise<{ path: string[] }> }) => React.JSX.Element;
const loadCatchAll = (): Promise<{ default: CatchAll }> =>
  import("../src/app/dashboard/[...path]/page.js");

function fulfilled<T>(value: T): Promise<T> {
  const thenable = {
    status: "fulfilled" as const,
    value,
    then(onFulfilled: (value: T) => unknown) {
      onFulfilled(value);
      return Promise.resolve(value);
    },
  };
  return thenable as unknown as Promise<T>;
}

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

const gate = vi.hoisted(() => {
  let releaseB!: (module: { default: () => React.JSX.Element }) => void;
  const bGate = new Promise<{ default: () => React.JSX.Element }>((resolve) => {
    releaseB = resolve;
  });
  return {
    bGate,
    releaseB: (component: () => React.JSX.Element) => releaseB({ default: component }),
  };
});

vi.mock("../src/web-routes.js", () => ({
  WEB_ROUTES: [
    {
      pattern: "/dashboard/a",
      load: () =>
        Promise.resolve({
          default: () => (
            <main>
              <p>stale page without a heading</p>
            </main>
          ),
        }),
    },
    { pattern: "/dashboard/b", load: () => gate.bGate },
  ],
}));

const GUIDE_B: PageGuide = {
  path: "/dashboard/b",
  page: "Bee",
  lead: "Stub guide for the navigation test.",
  overview: ["Stub."],
  sections: [],
  useCase: { title: "Stub", goal: "Stub.", steps: [], done: "Stub." },
};

function guideFor(pathname: string): PageGuide | null {
  return pathname === "/dashboard/b" ? GUIDE_B : null;
}

function h1Count(): number {
  return document.querySelectorAll("main h1").length;
}

function shell(
  pathname: string,
  CatchAll: CatchAll,
): React.JSX.Element {
  const path = pathname === "/dashboard/b" ? ["b"] : ["a"];
  // Next renders every route inside Suspense; the catch-all reads its params
  // with `use`, which suspends until they resolve.
  return (
    <React.Suspense fallback={null}>
      <CatchAll params={fulfilled({ path })} />
      <PageGuideHost pathname={pathname} guideFor={guideFor} />
    </React.Suspense>
  );
}

afterEach(() => {
  cleanup();
});

describe("dashboard catch-all navigation", () => {
  it("shows its own heading while the next route loads, never the old page", async () => {
    const { default: CatchAll } = await loadCatchAll();
    const { rerender } = render(shell("/dashboard/a", CatchAll));
    await screen.findByText("stale page without a heading");

    rerender(shell("/dashboard/b", CatchAll));
    await screen.findByRole("heading");
    expect(screen.queryByText("stale page without a heading")).toBeNull();
    expect(h1Count()).toBe(1);
  });

  it("never holds the automatic title and the page title at once", async () => {
    const { default: CatchAll } = await loadCatchAll();
    const { rerender } = render(shell("/dashboard/a", CatchAll));
    await screen.findByText("stale page without a heading");
    rerender(shell("/dashboard/b", CatchAll));
    await screen.findByRole("heading");
    // The host injects h1.k-autotitle when its effect meets a main without
    // an h1 and removes it a frame after the page's own h1 mounts. A strict
    // reader sampling that window meets both. The loading paint must already
    // carry the page's own heading, so no automatic title is ever injected.
    expect(document.querySelector("h1.k-autotitle")).toBeNull();
    await act(async () => {
      gate.releaseB(() => (
        <main>
          <h1>Bee</h1>
          <p>new page</p>
        </main>
      ));
    });
    expect(h1Count()).toBe(1);
  });

  it("keeps one heading after the new route mounts", async () => {
    const { default: CatchAll } = await loadCatchAll();
    gate.releaseB(() => (
      <main>
        <h1>Bee</h1>
        <p>new page</p>
      </main>
    ));
    render(shell("/dashboard/b", CatchAll));
    await screen.findByRole("heading", { name: "Bee" });
    expect(h1Count()).toBe(1);
  });
});
