"use client";
import * as React from "react";

type TextareaProps = {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  disabled?: boolean;
  error?: string;
  label?: string;
  id: string;
  rows?: number;
  maxLength?: number;
};

const focusCss = `.fp-textarea:focus-visible{outline:2px solid var(--color-accent);outline-offset:2px}`;
function ensureStyle() {
  if (typeof document === "undefined") return;
  if (document.getElementById("fp-textarea-style")) return;
  const s = document.createElement("style");
  s.id = "fp-textarea-style";
  s.textContent = focusCss;
  document.head.appendChild(s);
}

export function Textarea(props: TextareaProps): JSX.Element {
  if (typeof document !== "undefined") ensureStyle();
  const hasError = !!props.error;
  const errorId = `${props.id}-error`;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "4px", overflowWrap: "anywhere", maxWidth: "100%" }}>
      {props.label ? (
        <label htmlFor={props.id} style={{ fontSize: "14px", fontWeight: 500, overflowWrap: "anywhere", maxWidth: "100%", wordBreak: "break-word" }}>
          {props.label}
        </label>
      ) : null}
      <textarea
        id={props.id}
        value={props.value}
        placeholder={props.placeholder}
        disabled={props.disabled}
        rows={props.rows ?? 3}
        maxLength={props.maxLength}
        aria-invalid={hasError ? true : undefined}
        aria-describedby={hasError ? errorId : undefined}
        aria-label={props.label ? undefined : props.id}
        onChange={(e) => props.onChange(e.target.value)}
        className="fp-textarea"
        style={{
          padding: "8px 12px",
          borderRadius: "8px",
          border: hasError ? "1px solid var(--color-danger)" : "1px solid var(--color-border)",
          background: "var(--color-bg)",
          color: "var(--color-fg)",
          fontSize: "14px",
          width: "100%",
          boxSizing: "border-box",
          resize: "vertical",
          overflowWrap: "anywhere",
          maxWidth: "100%",
          wordBreak: "break-word",
        }}
      />
      {hasError ? (
        <p role="alert" id={errorId} style={{ fontSize: "12px", color: "var(--color-danger)", margin: 0, overflowWrap: "anywhere", maxWidth: "100%", wordBreak: "break-word" }}>
          {props.error}
        </p>
      ) : null}
    </div>
  );
}
