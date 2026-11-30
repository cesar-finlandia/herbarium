// The dashboard shell binding: the product shell around the dashboard children
// with the page guides (DP-UI-DASHBOARD WU-DASH-10), mounted by the dashboard layout.
// The session gate stays outermost in the layout; this wrapper only reads the
// pathname for the guide and the signed-in name for the shell.
"use client";
import * as React from "react";
import { usePathname } from "next/navigation";
import { httpAuth } from "@fp/product-shell";
import { AppShell } from "./AppShell.js";

export function DashboardShell(props: { children: React.ReactNode }): JSX.Element {
  const pathname = usePathname();
  const [userName, setUserName] = React.useState<string | undefined>(undefined);
  React.useEffect(() => {
    let cancelled = false;
    void httpAuth()
      .getSession()
      .then(
        (session) => {
          if (!cancelled) setUserName(session?.displayName ?? undefined);
        },
        () => {},
      );
    return () => {
      cancelled = true;
    };
  }, []);
  const signOut = React.useCallback(() => {
    void httpAuth()
      .signOut()
      .then(() => {
        window.location.assign("/");
      });
  }, []);
  return (
    <AppShell pathname={pathname} userName={userName} onSignOut={signOut}>
      {props.children}
    </AppShell>
  );
}

