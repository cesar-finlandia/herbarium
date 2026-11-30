import type * as React from "react";
import { RequireSession } from "@fp/product-shell";
import { DashboardShell } from "../../ui/DashboardShell.js";
import "@fp/ui/dash/dash.css";

// NEXT_PUBLIC_OPEN_ACCESS=1 runs the app without a sign-in, for a local run of this repository: identification, the Flora catalog and
// My finds need no account (the models are reached through Firebase AI Logic, the catalog is a set of static files and the finds stay on
// the device). The hosted app does not set it and asks for an account.
const OPEN_ACCESS = process.env.NEXT_PUBLIC_OPEN_ACCESS === "1";

export default function DashboardLayout({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <section>
      {OPEN_ACCESS ? (
        <DashboardShell>{children}</DashboardShell>
      ) : (
        <RequireSession>
          <DashboardShell>{children}</DashboardShell>
        </RequireSession>
      )}
    </section>
  );
}
