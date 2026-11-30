// The specimen photographs: one large photograph and up to two beside it, +N for the rest.
// Binds DP-UI §3.6: the 26 px organ badge sits on each photograph. All nine states of §3.6
// render through the state prop.
import * as React from "react";
import { Message } from "@fp/ui/craft";

export type PhotoCollageState =
  | "default"
  | "hover"
  | "focus-visible"
  | "active"
  | "disabled"
  | "loading"
  | "empty"
  | "error"
  | "degraded";

export interface CollagePhoto {
  src: string;
  alt: string;
  organ: string;
}

export interface PhotoCollageProps {
  photos: CollagePhoto[];
  state?: PhotoCollageState;
}

function Badge(props: { organ: string }): JSX.Element {
  return (
    <span
      style={{
        position: "absolute",
        top: 4,
        left: 4,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        minWidth: 26,
        height: 26,
        padding: "0 6px",
        borderRadius: 4,
        background: "var(--hb-bg-sunken)",
        border: "1px solid var(--hb-border-strong)",
        color: "var(--hb-text)",
        fontFamily: "var(--hb-font-text)",
        fontSize: 12,
        fontWeight: 600,
        lineHeight: "18px",
      }}
    >
      {props.organ}
    </span>
  );
}

export function PhotoCollage(props: PhotoCollageProps): JSX.Element {
  const { photos, state = "default" } = props;
  if (state === "loading") {
    return (
      <span
        aria-busy="true"
        aria-label="Photographs loading"
        data-state="loading"
        style={{ display: "inline-block", width: 240, height: 160, borderRadius: 4, background: "var(--hb-bg-raised)" }}
      />
    );
  }
  if (state === "empty" || photos.length === 0) {
    return (
      <span className="k-support" data-state="empty">
        No photographs yet
      </span>
    );
  }
  if (state === "error") {
    return (
      <span data-state="error">
        <Message kind="callout" tone="danger" title="Photographs unavailable">
          The specimen photographs could not be loaded from this device.
        </Message>
      </span>
    );
  }
  const [first, ...rest] = photos;
  const beside = rest.slice(0, 2);
  const overflow = photos.length - 1 - beside.length;
  if (state === "degraded") {
    return (
      <span data-state="degraded">
        <Message kind="callout" tone="degraded" title="Photographs unconfirmed">
          Showing the stored photographs; the newest capture did not arrive.
        </Message>
      </span>
    );
  }
  return (
    <span
      data-state={state}
      aria-disabled={state === "disabled" ? "true" : undefined}
      tabIndex={state === "focus-visible" ? 0 : undefined}
      style={{
        display: "inline-grid",
        gridTemplateColumns: "2fr 1fr",
        gap: 8,
        borderRadius: 4,
        padding: state === "default" ? 0 : 4,
        background:
          state === "hover" ? "var(--hb-bg-raised)" : state === "active" ? "var(--hb-bg-sunken)" : "transparent",
        outline: state === "focus-visible" ? "2px solid var(--hb-focus)" : "none",
        outlineOffset: state === "focus-visible" ? 2 : undefined,
        opacity: state === "disabled" ? 0.55 : 1,
      }}
    >
      <span style={{ position: "relative", display: "block" }}>
        <img src={first.src} alt={first.alt} style={{ display: "block", width: "100%", borderRadius: 4 }} />
        <Badge organ={first.organ} />
      </span>
      <span style={{ display: "grid", gap: 8 }}>
        {beside.map((photo) => (
          <span key={photo.src} style={{ position: "relative", display: "block" }}>
            <img src={photo.src} alt={photo.alt} style={{ display: "block", width: "100%", borderRadius: 4 }} />
            <Badge organ={photo.organ} />
          </span>
        ))}
        {overflow > 0 ? <span className="k-label">+{overflow} more</span> : null}
      </span>
    </span>
  );
}
