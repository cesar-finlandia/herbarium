// The application shell of Herbarium: the app bar, the page grid, the banner slot and the bottom bar.
// Binds DP-UI §3.5 and §3.6: the lockup at the left, the product destinations, the account menu,
// the ModeToggle (storage key herbarium.theme) at the far right; no app-wide How it works button.
// The stylesheets live here (tokens, aliases, fonts, the craft kit, the page guide, the base
// element stylesheet): the root layout is managed by the Studio and DP-LANDING and this plan
// does not edit it (ruling of 2026-11-24 on C-001).
"use client";
import "./styles/tokens.css";
import "./styles/aliases.css";
import "./styles/fonts.css";
import "@fp/ui/craft/craft.css";
import "@fp/ui/craft/page-guide.css";
import "./styles/base.css";
import "./styles/identify.css";
import * as React from "react";
import { FirstRunTour, ModeToggle, PageGuideHost } from "@fp/ui/craft";
import { Icon } from "@fp/ui/dash";
import type { PageGuide, Placement } from "@fp/ui/craft";
import { helpContent } from "./helpContent";
import { ICON_DESTINATION } from "./icons";
import { Lockup } from "./Lockup";
import { BottomBar, type BottomDestination } from "./BottomBar";

export interface AppShellProps {
  children?: React.ReactNode;
  /** The open route; the dashboard plan passes the router pathname. Defaults to the home route. */
  pathname?: string;
  /** The signed-in person's name; absent while the session loads. */
  userName?: string;
  /** The system-message banner slot, above the content. */
  banner?: React.ReactNode;
  /** The bottom-bar destination; derived from the pathname unless given. */
  bottomActive?: BottomDestination;
  /** The page guides; null until DP-UI-DASHBOARD WU-DASH-10 writes them, so no button is drawn. */
  guideFor?: (pathname: string) => PageGuide | null;
  /** Where each widget goes; the placement table arrives with DP-UI-DASHBOARD. */
  placementOf?: (id: string) => Placement;
  /** Runs after the person asks for the app tour from a page guide. */
  onTakeTour?: () => void;
  /** Signs the person out. The dashboard shell passes the real sign-out, so the
      marketing header can stay off the dashboard routes (DP-UI-DASHBOARD, ruling C-025);
      without it Log out stays a plain link to the login page. */
  onSignOut?: () => void;
}

const TOP: (id: string) => Placement = () => "top";
const NO_GUIDE: (pathname: string) => PageGuide | null = () => null;

const DESTINATIONS: Array<{ id: string; label: string; href: string }> = [
  { id: "identify", label: "Identify", href: "/dashboard" },
  { id: "finds", label: "My finds", href: "/dashboard/finds" },
  { id: "flora", label: "Flora", href: "/dashboard/flora" },
];

function bottomFor(pathname: string): BottomDestination {
  if (pathname.startsWith("/dashboard/flora")) return "flora";
  if (pathname.startsWith("/dashboard/finds")) return "finds";
  if (pathname.startsWith("/dashboard/settings")) return "me";
  return "identify";
}
export function AppShell(props: AppShellProps): JSX.Element {
  const {
    children,
    pathname = "/dashboard",
    userName,
    banner,
    bottomActive,
    guideFor = NO_GUIDE,
    placementOf = TOP,
    onTakeTour,
    onSignOut,
  } = props;
  // Each request for the tour remounts it, so it opens even after it was finished once.
  const [tourCycle, setTourCycle] = React.useState(0);
  const takeTour = React.useCallback(() => {
    setTourCycle((cycle) => cycle + 1);
    onTakeTour?.();
  }, [onTakeTour]);
  return (
    <div className="hb-shell" data-shell="herbarium">
      <header
        className="hb-appbar"
        style={{
          display: "flex",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 16,
          minHeight: 56,
          padding: "0 16px",
          background: "var(--hb-bg-elevated)",
          borderBottom: "1px solid var(--hb-border)",
        }}
      >
        <a
          href="/dashboard"
          aria-label="Herbarium, identify a plant"
          style={{ display: "inline-flex", color: "inherit", textDecoration: "none" }}
        >
          <Lockup />
        </a>
        <nav aria-label="Product" className="hb-appbar-nav" style={{ display: "flex", alignItems: "center", gap: 4, minWidth: 0, overflowX: "auto" }}>
          {DESTINATIONS.map((destination) => (
            <a
              key={destination.href}
              href={destination.href}
              aria-label={destination.label}
              aria-current={pathname === destination.href ? "page" : undefined}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "8px 12px",
                borderRadius: 4,
                fontFamily: "var(--hb-font-display)",
                fontWeight: 700,
                fontSize: 15,
                lineHeight: "20px",
                color: pathname === destination.href ? "var(--hb-accent)" : "var(--hb-text)",
                background: pathname === destination.href ? "var(--hb-accent-soft)" : "transparent",
                textDecoration: "none",
              }}
            >
              <Icon name={ICON_DESTINATION[destination.id] ?? "dot"} size={16} />
              <span className="hb-top-link-label">{destination.label}</span>
            </a>
          ))}
        </nav>
        <span style={{ flex: 1 }} />
        <details className="hb-more">
          <summary>More</summary>
          <div className="hb-more-menu">
            {userName === undefined ? null : <span className="k-support hb-username">{userName}</span>}
            <a href="/dashboard/settings">Settings</a>
            <ModeToggle storageKey="herbarium.theme" label="Dark mode" />
            {userName === undefined ? null : onSignOut === undefined ? (
              <a href="/login">Sign out</a>
            ) : (
              <button
                type="button"
                onClick={onSignOut}
                style={{
                  fontSize: 15,
                  fontFamily: "inherit",
                  color: "inherit",
                  background: "transparent",
                  border: "none",
                  padding: "4px 0",
                  cursor: "pointer",
                  textAlign: "left",
                  textDecoration: "underline",
                }}
              >
                Sign out
              </button>
            )}
          </div>
        </details>
      </header>
      {banner === undefined ? null : <div data-banner>{banner}</div>}
      <div
        className="hb-page-grid"
        style={{ maxWidth: 1280, margin: "0 auto", padding: "16px 16px 32px" }}
      >
        {children}
      </div>
      <BottomBar active={bottomActive ?? bottomFor(pathname)} />
      <PageGuideHost
        pathname={pathname}
        guideFor={guideFor}
        regions={helpContent.regions}
        placementOf={placementOf}
        onTakeTour={takeTour}
      />
      <FirstRunTour
        key={tourCycle}
        storageKey="herbarium.tour"
        steps={helpContent.tour}
        labels={helpContent.tourLabels}
        open={tourCycle > 0 ? true : undefined}
        onClose={() => setTourCycle(0)}
      />
    </div>
  );
}


