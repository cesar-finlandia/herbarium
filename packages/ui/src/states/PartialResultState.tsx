"use client";
import * as React from "react";
import type { DegradedInfo } from "@fp/kernel";
import { DegradedState } from "./DegradedState.js";

type PartialResultStateProps = {
  title: string;
  description: string;
  degraded: DegradedInfo;
  children?: React.ReactNode;
};

function truncate(text: string | undefined, limit = 5000): { display: string; full: string | undefined } {
  if (!text) return { display: "", full: undefined };
  if (text.length > limit) return { display: text.slice(0, limit) + "...", full: text };
  return { display: text, full: undefined };
}

export function PartialResultState(props: PartialResultStateProps): JSX.Element {
  const t = truncate(props.title);
  const d = truncate(props.description);
  return (
    <div
      data-testid="partial-result-state"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "12px",
        overflowWrap: "anywhere",
        maxWidth: "100%",
      }}
    >
      <DegradedState degraded={props.degraded} title={t.display} description={d.display} />
      {/* also ensure title attribute holds full for hostile truncation */}
      <div style={{ display: "none" }} title={t.full} aria-hidden="true" />
      <div style={{ display: "none" }} title={d.full} aria-hidden="true" />
      <div
        data-testid="partial-content"
        style={{
          opacity: 0.9,
          overflowWrap: "anywhere",
          maxWidth: "100%",
          wordBreak: "break-word",
        }}
      >
        {props.children}
      </div>
    </div>
  );
}
