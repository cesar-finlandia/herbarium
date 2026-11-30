"use client";
import * as React from "react";
import { Button } from "../primitives/Button.js";

type ErrorStateProps = {
  title: string;
  description: string;
  retry?: { label: string; onClick: () => void };
  errorCode?: string;
};

function truncate(text: string | undefined, limit = 5000): { display: string; full: string | undefined } {
  if (!text) return { display: "", full: undefined };
  if (text.length > limit) return { display: text.slice(0, limit) + "...", full: text };
  return { display: text, full: undefined };
}

export function ErrorState(props: ErrorStateProps): JSX.Element {
  const t = truncate(props.title);
  const d = truncate(props.description);
  const codeTrunc = props.errorCode && props.errorCode.length > 5000
    ? { display: props.errorCode.slice(0, 5000) + "...", full: props.errorCode }
    : { display: props.errorCode, full: undefined as string | undefined };
  return (
    <div
      data-testid="error-state"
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
      <div aria-hidden="true" style={{ fontSize: "32px" }}>⚠</div>
      <h3
        style={{ margin: 0, fontSize: "16px", fontWeight: 600, overflowWrap: "anywhere", maxWidth: "100%" }}
        title={t.full}
      >
        {t.display || "Error"}
      </h3>
      <p
        style={{ margin: 0, fontSize: "14px", color: "var(--color-muted)", overflowWrap: "anywhere", maxWidth: "100%" }}
        title={d.full}
      >
        {d.display}
      </p>
      {props.errorCode ? (
        <code
          aria-label={`error code ${props.errorCode}`}
          title={codeTrunc.full}
          style={{
            fontSize: "12px",
            fontFamily: "var(--font-mono)",
            background: "var(--color-muted)",
            padding: "4px 8px",
            borderRadius: "4px",
            overflowWrap: "anywhere",
            maxWidth: "100%",
            wordBreak: "break-all",
          }}
        >
          {codeTrunc.display}
        </code>
      ) : null}
      {props.retry ? (
        <Button variant="primary" onClick={props.retry.onClick}>
          {props.retry.label}
        </Button>
      ) : null}
    </div>
  );
}
