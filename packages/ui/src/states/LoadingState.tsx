"use client";
import * as React from "react";
import { Skeleton } from "../primitives/Skeleton.js";

type LoadingStateProps = {
  label?: string;
};

function truncate(text: string | undefined, limit = 5000): { display: string; full: string | undefined } {
  if (!text) return { display: "", full: undefined };
  if (text.length > limit) return { display: text.slice(0, limit) + "...", full: text };
  return { display: text, full: undefined };
}

export function LoadingState(props: LoadingStateProps): JSX.Element {
  const rawLabel = props.label ?? "Loading";
  const t = truncate(rawLabel);
  return (
    <div
      data-testid="loading-state"
      role="status"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "8px",
        padding: "24px",
        overflowWrap: "anywhere",
        maxWidth: "100%",
      }}
    >
      <Skeleton width="100%" height="16px" />
      <Skeleton width="100%" height="16px" />
      <Skeleton width="100%" height="16px" />
      <div
        role="status"
        aria-label="Loading"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: "8px",
          marginTop: "8px",
        }}
      >
        <span
          aria-hidden="true"
          style={{
            width: "16px",
            height: "16px",
            border: "2px solid currentColor",
            borderTopColor: "transparent",
            borderRadius: "50%",
            display: "inline-block",
            animation: "spin 0.6s linear infinite",
          }}
        />
        <span title={t.full} style={{ fontSize: "14px", overflowWrap: "anywhere", maxWidth: "100%", wordBreak: "break-word" }}>
          {t.display}
        </span>
      </div>
      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    </div>
  );
}
