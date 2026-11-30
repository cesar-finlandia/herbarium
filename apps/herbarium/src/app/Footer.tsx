"use client";
import * as React from "react";
import { usePathname } from "next/navigation";
import { NAV } from "../studio/nav.generated";

// The marketing footer (the nav links under the page). It is not drawn on /dashboard routes:
// the app shell there carries the product navigation, and the footer links would only repeat it
// below the bottom bar (DP-UI-DASHBOARD, ruling on C-026). Public pages keep the footer unchanged.
export function Footer(): React.JSX.Element | null {
  const pathname = usePathname();
  if (pathname === "/dashboard" || pathname.startsWith("/dashboard/")) return null;
  return (
    <footer>
      <nav aria-label="Footer">
        {NAV.map((item) => (
          <a key={item.href} href={item.href}>
            {item.label}
          </a>
        ))}
      </nav>
    </footer>
  );
}
