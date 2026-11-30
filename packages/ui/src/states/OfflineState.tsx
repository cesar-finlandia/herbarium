"use client";
import * as React from "react";
import { Button } from "../primitives/Button.js";

type OfflineStateProps = {
  title?: string;
  description?: string;
  onRetry?: () => void;
};

function truncate(text: string | undefined, limit = 5000): { display: string; full: string | undefined } {
  if (!text) return { display: "", full: undefined };
  if (text.length > limit) return { display: text.slice(0, limit) + "...", full: text };
  return { display: text, full: undefined };
}

export function OfflineState(props: OfflineStateProps): JSX.Element {
  const rawTitle = props.title ?? "You are offline";
  const rawDesc = props.description ?? "Check your connection and try again.";
  const t = truncate(rawTitle);
  const d = truncate(rawDesc);
  return (
    <div
      data-testid="offline-state"
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "8px",
        padding: "24px",
        textAlign: "center",
        overflowWrap: "anywhere",
        maxWidth: "100%",
        wordBreak: "break-word",
      }}
    >
      <div aria-hidden="true" style={{ fontSize: "32px" }}>📡</div>
      <h3
        style={{ margin: 0, fontSize: "16px", fontWeight: 600, overflowWrap: "anywhere", maxWidth: "100%" }}
        title={t.full}
      >
        {t.display}
      </h3>
      <p
        style={{ margin: 0, fontSize: "14px", color: "var(--color-muted)", overflowWrap: "anywhere", maxWidth: "100%" }}
        title={d.full}
      >
        {d.display}
      </p>
      {props.onRetry ? (
        <Button variant="primary" onClick={props.onRetry}>
          Retry
        </Button>
      ) : null}
    </div>
  );
}
