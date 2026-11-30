// The bottom bar: the phone destinations (under 700 px and in the Android app).
// Binds DP-UI §3.6: Flora, Circle, Capture (centred, larger), Records, Me; the capture
// control is a 56 px accent circle with an accent-contrast glyph; the others keep 48 px targets.
import * as React from "react";
import { Message } from "@fp/ui/craft";
import { Icon } from "@fp/ui/dash";
import { ICON_DESTINATION } from "./icons";

export type BottomBarState =
  | "default"
  | "hover"
  | "focus-visible"
  | "active"
  | "disabled"
  | "loading"
  | "empty"
  | "error"
  | "degraded";

export type BottomDestination = "identify" | "finds" | "flora" | "me";

export interface BottomBarProps {
  active: BottomDestination;
  state?: BottomBarState;
}

const DESTINATIONS: Array<{ id: BottomDestination; label: string; href: string }> = [
  { id: "finds", label: "My finds", href: "/dashboard/finds" },
  { id: "identify", label: "Identify", href: "/dashboard" },
  { id: "flora", label: "Flora", href: "/dashboard/flora" },
  { id: "me", label: "More", href: "/dashboard/settings" },
];
export function BottomBar(props: BottomBarProps): JSX.Element {
  const { active, state = "default" } = props;
  if (state === "loading") {
    return (
      <nav
        aria-label="Product"
        aria-busy="true"
        data-state="loading"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-around",
          background: "var(--hb-bg-elevated)",
          borderTop: "1px solid var(--hb-border)",
          padding: "12px 8px",
        }}
      >
        <span
          aria-label="Destinations loading"
          style={{ display: "inline-block", width: 200, height: 20, borderRadius: 4, background: "var(--hb-bg-raised)" }}
        />
      </nav>
    );
  }
  if (state === "error") {
    return (
      <nav aria-label="Product" data-state="error">
        <Message kind="callout" tone="danger" title="Destinations unavailable">
          The product destinations could not be loaded.
        </Message>
      </nav>
    );
  }
  if (state === "empty") {
    return (
      <nav aria-label="Product" data-state="empty">
        <span className="k-support">No destinations</span>
      </nav>
    );
  }
  const bar = (
    <nav
      aria-label="Product"
      data-state={state}
      className="hb-bottombar"
      aria-disabled={state === "disabled" ? "true" : undefined}
      tabIndex={state === "focus-visible" ? 0 : undefined}
      style={{
        alignItems: "center",
        justifyContent: "space-around",
        background:
          state === "hover" ? "var(--hb-bg-raised)" : state === "active" ? "var(--hb-bg-sunken)" : "var(--hb-bg-elevated)",
        borderTop: "1px solid var(--hb-border)",
        padding: "4px 8px calc(4px + env(safe-area-inset-bottom))",
        outline: state === "focus-visible" ? "2px solid var(--hb-focus)" : "none",
        outlineOffset: state === "focus-visible" ? 2 : undefined,
        opacity: state === "disabled" ? 0.55 : 1,
      }}
    >
      {DESTINATIONS.map((destination) =>
        destination.id === "identify" ? (
          <a
            key={destination.id}
            href={destination.href}
            aria-label={destination.label}
            aria-current={active === destination.id ? "page" : undefined}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 56,
              height: 56,
              borderRadius: "50%",
              background: "var(--hb-accent)",
              color: "var(--hb-accent-contrast)",
            }}
          >
            <Icon name={ICON_DESTINATION[destination.id] ?? "camera"} />
          </a>
        ) : (
          <a
            key={destination.id}
            href={destination.href}
            aria-current={active === destination.id ? "page" : undefined}
            style={{
              display: "inline-flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 2,
              minWidth: 48,
              minHeight: 48,
              fontFamily: "var(--hb-font-text)",
              fontWeight: 600,
              fontSize: 13,
              lineHeight: "18px",
              color: active === destination.id ? "var(--hb-accent)" : "var(--hb-text-muted)",
              textDecoration: "none",
            }}
          >
            <Icon name={ICON_DESTINATION[destination.id] ?? "dot"} size={20} />
            {destination.label}
          </a>
        ),
      )}
    </nav>
  );
  if (state === "degraded") {
    return (
      <span data-state="degraded">
        {bar}
        <Message kind="callout" tone="degraded" title="Destinations unconfirmed">
          Showing the stored destinations; the newest route did not arrive.
        </Message>
      </span>
    );
  }
  return bar;
}


