// The reading-lane chip: a neutral chip that never uses colour to mean anything.
// Binds DP-UI §3.2 and §3.6: the filled dot for readings made on this device, the ring for
// readings checked in the cloud; sunken background, border, text, 12 px caption. The shape is
// the meaning. All nine states of §3.6 render through the state prop.
import * as React from "react";
import { Message } from "@fp/ui/craft";

export type LaneChipState =
  | "default"
  | "hover"
  | "focus-visible"
  | "active"
  | "disabled"
  | "loading"
  | "empty"
  | "error"
  | "degraded";

export interface LaneChipProps {
  lane: "device" | "cloud";
  state?: LaneChipState;
}

const COPY: Record<LaneChipProps["lane"], string> = {
  device: "On device",
  cloud: "In cloud",
};

function Dot(props: { lane: "device" | "cloud" }): JSX.Element {
  const filled = props.lane === "device";
  return (
    <span
      aria-hidden="true"
      style={{
        display: "inline-block",
        width: 10,
        height: 10,
        borderRadius: "50%",
        background: filled ? "var(--hb-text)" : "transparent",
        border: "2px solid var(--hb-text)",
        flex: "none",
      }}
    />
  );
}

export function LaneChip(props: LaneChipProps): JSX.Element {
  const { lane, state = "default" } = props;
  const interactive = state === "hover" || state === "focus-visible" || state === "active";
  if (state === "loading") {
    return (
      <span
        aria-busy="true"
        aria-label="Lane loading"
        data-state="loading"
        style={{
          display: "inline-block",
          width: 96,
          height: 20,
          borderRadius: 999,
          background: "var(--hb-bg-raised)",
        }}
      />
    );
  }
  if (state === "empty") {
    return (
      <span className="k-label" data-state="empty">
        No reading
      </span>
    );
  }
  if (state === "error") {
    return (
      <span data-state="error">
        <Message kind="callout" tone="danger" title="Lane unknown">
          The reading lane could not be determined.
        </Message>
      </span>
    );
  }
  if (state === "degraded") {
    return (
      <span data-state="degraded">
        <Message kind="callout" tone="degraded" title="Lane unconfirmed">
          Showing the last known lane. {COPY[lane]}.
        </Message>
      </span>
    );
  }
  return (
    <span
      className="k-label"
      data-lane={lane}
      data-state={state}
      aria-disabled={state === "disabled" ? "true" : undefined}
      tabIndex={state === "focus-visible" ? 0 : undefined}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        fontWeight: 600,
        padding: "3px 10px",
        borderRadius: 999,
        background:
          state === "hover" ? "var(--hb-bg-raised)" : state === "active" ? "var(--hb-bg-sunken)" : "var(--hb-bg-sunken)",
        border: "1px solid var(--hb-border)",
        color: "var(--hb-text)",
        outline: state === "focus-visible" ? "2px solid var(--hb-focus)" : "none",
        outlineOffset: state === "focus-visible" ? 2 : undefined,
        opacity: state === "disabled" ? 0.55 : 1,
        cursor: interactive ? "default" : undefined,
      }}
    >
      <Dot lane={lane} />
      {COPY[lane]}
    </span>
  );
}
