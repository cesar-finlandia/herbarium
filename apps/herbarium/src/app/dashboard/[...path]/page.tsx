"use client";

// Catch-all dashboard route (DP-APP-HOST WU-APP-HOST-08): resolves the URL with the one
// pure function, loads the row's page and renders it with the params. Unknown URLs show
// `This page does not exist.` with a link back to the dashboard.
import { use, useEffect, useState } from "react";
import type { ComponentType } from "react";
import Link from "next/link";
import { matchRoute } from "../../../web-match.js";
import { WEB_ROUTES } from "../../../web-routes.js";
import { STRINGS } from "../../../ui/strings.js";

interface Loaded {
  Component: ComponentType<{ params: Record<string, string> }>;
  routeParams: Record<string, string>;
}

export default function DashboardCatchAll({ params }: { params: Promise<{ path: string[] }> }): React.JSX.Element | null {
  const { path } = use(params);
  const [view, setView] = useState<Loaded | null>(null);
  const [missing, setMissing] = useState(false);
  const full = `/dashboard/${path.join("/")}`;
  useEffect(() => {
    // The navigation paints its own loading state with the page's heading
    // from the first paint: the previous page never shows under the new
    // address, and the guide host always meets an h1, so it never injects
    // its automatic title (the injected title and the page's own made two
    // h1 for a frame, which strict readers fail on). Resetting the view is
    // part of it: without the reset the stale page stays mounted while the
    // new chunk loads.
    setView(null);
    setMissing(false);
    // F-43-47: the offline shell may serve a cached dashboard document whose
    // embedded route state names another page. The live URL is authoritative:
    // it matches the address the person asked for in every case (online the
    // two agree). The params stay as the fallback for non-URL bootstraps.
    const patterns = WEB_ROUTES.map((route) => route.pattern);
    const matched =
      matchRoute(window.location.pathname, patterns) ?? matchRoute(full, patterns);
    if (matched === null) {
      setMissing(true);
      return;
    }
    const route = WEB_ROUTES.find((candidate) => candidate.pattern === matched.pattern);
    if (route === undefined) {
      setMissing(true);
      return;
    }
    route
      .load()
      .then((m) => setView({ Component: m.default, routeParams: matched.params }))
      .catch(() => setMissing(true));
  }, [full]);
  if (missing) {
    return (
      <main>
        <p>This page does not exist.</p>
        <Link href="/dashboard">Back to the dashboard</Link>
      </main>
    );
  }
  if (view === null) {
    // The heading tells the guide host that the page has one from its first
    // paint, so the host anchors to it instead of injecting its own.
    return (
      <main>
        <h1>Loading</h1>
        <p>{STRINGS.routeLoading}</p>
      </main>
    );
  }
  return <view.Component params={view.routeParams} />;
}
