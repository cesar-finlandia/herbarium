"use client";
import * as React from "react";
import type { DegradedInfo } from "@fp/kernel";
import { Badge } from "../primitives/Badge.js";

type DegradedStateProps = {
  degraded: DegradedInfo;
  title?: string;
  description?: string;
};

function truncate(text: string | undefined, limit = 5000): { display: string; full: string | undefined } {
  if (!text) return { display: "", full: undefined };
  if (text.length > limit) return { display: text.slice(0, limit) + "...", full: text };
  return { display: text, full: undefined };
}

export function DegradedState(props: DegradedStateProps): JSX.Element {
  const fallback = props.degraded?.fallbackSource ? String(props.degraded.fallbackSource).toLowerCase() : "unknown";
  const titleRaw = props.title ?? "Degraded result";
  const descRaw = props.description ?? props.degraded?.reason ?? "";
  const t = truncate(titleRaw);
  const d = truncate(descRaw);
  const reasonTrunc = truncate(props.degraded?.reason);
  return (
    <div
      data-testid="degraded-state"
      role="status"
      aria-live="polite"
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
        background: "#fefce8",
        border: "1px solid #fde047",
        borderRadius: "8px",
      }}
    >
      <Badge variant="warning">{fallback}</Badge>
      <h3
        style={{ margin: 0, fontSize: "16px", fontWeight: 600, overflowWrap: "anywhere", maxWidth: "100%" }}
        title={t.full}
      >
        {t.display}
      </h3>
      <p
        style={{ margin: 0, fontSize: "14px", color: "var(--color-muted)", overflowWrap: "anywhere", maxWidth: "100%" }}
        title={d.full ?? reasonTrunc.full}
      >
        {d.display}
      </p>
    </div>
  );
}
