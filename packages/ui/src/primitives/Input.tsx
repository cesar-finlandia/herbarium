"use client";
import * as React from "react";

type InputProps = {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string | undefined;
  disabled?: boolean | undefined;
  error?: string | undefined;
  label?: string | undefined;
  id: string;
  type?: "text" | "email" | "password" | "number" | "search" | "tel" | "url" | undefined;
  required?: boolean | undefined;
};

const focusCss = `.fp-input:focus-visible{outline:2px solid var(--color-accent, #0A7C6E);outline-offset:2px}`;
function ensureStyle() {
  if (typeof document === "undefined") return;
  if (document.getElementById("fp-input-style")) return;
  const s = document.createElement("style");
  s.id = "fp-input-style";
  s.textContent = focusCss;
  document.head.appendChild(s);
}

export function Input(props: InputProps): JSX.Element {
  if (typeof document !== "undefined") ensureStyle();
  const hasError = !!props.error;
  const errorId = `${props.id}-error`;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "4px", overflowWrap: "anywhere", maxWidth: "100%" }}>
      {props.label ? (
        <label
          htmlFor={props.id}
          style={{ fontSize: "14px", fontWeight: 500, overflowWrap: "anywhere", maxWidth: "100%", wordBreak: "break-word" }}
        >
          {props.label}
          {props.required ? <span aria-hidden="true" style={{ color: "var(--color-danger, #b33835)", marginLeft: "4px" }}>*</span> : null}
        </label>
      ) : null}
      <input
        id={props.id}
        type={props.type ?? "text"}
        value={props.value}
        placeholder={props.placeholder}
        disabled={props.disabled}
        required={props.required}
        aria-invalid={hasError ? true : undefined}
        aria-describedby={hasError ? errorId : undefined}
        aria-label={props.label ? undefined : props.id}
        onChange={(e) => props.onChange(e.target.value)}
        className="fp-input"
        style={{
          padding: "8px 12px",
          borderRadius: "8px",
          border: hasError ? "1px solid var(--color-danger, #b33835)" : "1px solid var(--color-border, #d8d3c8)",
          background: "var(--color-bg, #ffffff)",
          color: "var(--color-fg, #1c1a17)",
          fontSize: "14px",
          width: "100%",
          boxSizing: "border-box",
          overflowWrap: "anywhere",
          maxWidth: "100%",
        }}
      />
      {hasError ? (
        <p
          role="alert"
          id={errorId}
          style={{ fontSize: "12px", color: "var(--color-danger, #b33835)", margin: 0, overflowWrap: "anywhere", maxWidth: "100%", wordBreak: "break-word" }}
        >
          {props.error}
        </p>
      ) : null}
    </div>
  );
}
