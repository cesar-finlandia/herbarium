// The route wrapper: the root a product places its widgets in, with the markers
// the dashboard audit reads. Binds product-ui.spec.md sections 12.5 and 12.11.
"use client";
import * as React from "react";
import { usePrefersReducedMotion } from "./motion";

export interface DashboardRouteProps {
  id: string;
  ready?: boolean;
  /** The element drawn. A page that already has its own <main> passes "div": two main landmarks in one page break screen-reader navigation. */
  as?: "main" | "div";
  children: React.ReactNode;
}

const SETTLE_DELAY_MS = 500;

export function DashboardRoute(props: DashboardRouteProps): JSX.Element {
  const { id, ready = true, as = "main", children } = props;
  const Root = as;
  const reduced = usePrefersReducedMotion();
  const [settled, setSettled] = React.useState(false);

  React.useEffect(() => {
    if (!ready) {
      setSettled(false);
      return;
    }
    if (reduced) {
      setSettled(true);
      return;
    }
    const timer = setTimeout(() => setSettled(true), SETTLE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [ready, reduced]);

  return (
    <Root className="dash-route" data-dashboard-route={id} data-settled={settled ? "true" : "false"} data-motion={reduced ? "off" : "on"}>
      {children}
    </Root>
  );
}
