// The trait agreement in plain words: how many of the key's traits match, and the unseen named.
// Binds DP-UI §3.6: the trait values are the subject role (15 px 700 Inter); never a percentage,
// a bar or a score. The unseen list is the support role. All nine states of §3.6 render through
// the state prop. (.k-subject has no kit class yet: the class name is carried and the scale is
// applied inline until the kit owner adds it; see run/progress/DP-UI.md.)
import * as React from "react";
import { Message } from "@fp/ui/craft";

export type TraitFitState =
  | "default"
  | "hover"
  | "focus-visible"
  | "active"
  | "disabled"
  | "loading"
  | "empty"
  | "error"
  | "degraded";

export interface TraitFitProps {
  agreed: number;
  total: number;
  unseen: string[];
  state?: TraitFitState;
}

export function TraitFit(props: TraitFitProps): JSX.Element {
  const { agreed, total, unseen, state = "default" } = props;
  if (state === "loading") {
    return (
      <span
        aria-busy="true"
        aria-label="Trait agreement loading"
        data-state="loading"
        style={{
          display: "inline-block",
          width: 180,
          height: 20,
          borderRadius: 4,
          background: "var(--hb-bg-raised)",
        }}
      />
    );
  }
  if (state === "empty") {
    return (
      <span className="k-support" data-state="empty">
        No traits yet
      </span>
    );
  }
  if (state === "error") {
    return (
      <span data-state="error">
        <Message kind="callout" tone="danger" title="Traits unavailable">
          The trait agreement could not be read from this record.
        </Message>
      </span>
    );
  }
  if (state === "degraded") {
    return (
      <span data-state="degraded">
        <Message kind="callout" tone="degraded" title="Trait agreement unconfirmed">
          Showing the last reading: {agreed} of {total} traits agree
          {unseen.length === 0 ? "." : ` (not seen: ${unseen.join(", ")}).`}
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
        display: "inline-block",
        borderRadius: 4,
        background:
          state === "hover" ? "var(--hb-bg-raised)" : state === "active" ? "var(--hb-bg-sunken)" : "transparent",
        outline: state === "focus-visible" ? "2px solid var(--hb-focus)" : "none",
        outlineOffset: state === "focus-visible" ? 2 : undefined,
        opacity: state === "disabled" ? 0.55 : 1,
      }}
    >
      <span
        className="k-subject"
        style={{ fontFamily: "var(--hb-font-text)", fontSize: 15, fontWeight: 700, lineHeight: "22px" }}
      >
        {agreed} of {total} traits agree
      </span>
      {unseen.length === 0 ? null : <span className="k-support"> (not seen: {unseen.join(", ")})</span>}
    </span>
  );
}
