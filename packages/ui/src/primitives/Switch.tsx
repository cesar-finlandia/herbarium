"use client";
import * as React from "react";

type SwitchProps = {
  checked: boolean;
  onCheckedChange: (c: boolean) => void;
  label?: string;
  id: string;
  disabled?: boolean;
};

const focusCss = `.fp-switch:focus-visible{outline:2px solid var(--color-accent);outline-offset:2px}`;
function ensureStyle() {
  if (typeof document === "undefined") return;
  if (document.getElementById("fp-switch-style")) return;
  const s = document.createElement("style");
  s.id = "fp-switch-style";
  s.textContent = focusCss;
  document.head.appendChild(s);
}

export function Switch(props: SwitchProps): JSX.Element {
  if (typeof document !== "undefined") ensureStyle();
  const toggle = () => {
    if (props.disabled) return;
    props.onCheckedChange(!props.checked);
  };
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      toggle();
    }
  };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "8px", overflowWrap: "anywhere", maxWidth: "100%" }}>
      <button
        id={props.id}
        role="switch"
        aria-checked={props.checked}
        aria-label={props.label ? undefined : props.id}
        disabled={props.disabled}
        onClick={toggle}
        onKeyDown={handleKeyDown}
        className="fp-switch"
        style={{
          width: "36px",
          height: "20px",
          borderRadius: "9999px",
          background: props.checked ? "var(--color-accent)" : "var(--color-border)",
          border: "none",
          position: "relative",
          cursor: props.disabled ? "not-allowed" : "pointer",
          opacity: props.disabled ? 0.6 : 1,
          transition: "background 150ms ease-out",
          flexShrink: 0,
        }}
      >
        <span
          style={{
            position: "absolute",
            top: "2px",
            left: props.checked ? "18px" : "2px",
            width: "16px",
            height: "16px",
            borderRadius: "50%",
            background: "white",
            transition: "left 150ms ease-out",
            boxShadow: "0 1px 2px rgba(0,0,0,0.1)",
          }}
        />
      </button>
      {props.label ? (
        <label htmlFor={props.id} style={{ fontSize: "14px", cursor: props.disabled ? "not-allowed" : "pointer", overflowWrap: "anywhere", maxWidth: "100%", wordBreak: "break-word" }}>
          {props.label}
        </label>
      ) : null}
    </div>
  );
}
