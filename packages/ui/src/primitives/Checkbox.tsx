"use client";
import * as React from "react";

type CheckboxProps = {
  checked: boolean;
  onCheckedChange: (c: boolean) => void;
  label?: string;
  id: string;
  disabled?: boolean;
};

const focusCss = `.fp-checkbox:focus-visible{outline:2px solid var(--color-accent);outline-offset:2px}`;
function ensureStyle() {
  if (typeof document === "undefined") return;
  if (document.getElementById("fp-checkbox-style")) return;
  const s = document.createElement("style");
  s.id = "fp-checkbox-style";
  s.textContent = focusCss;
  document.head.appendChild(s);
}

export function Checkbox(props: CheckboxProps): JSX.Element {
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
      <input
        id={props.id}
        type="checkbox"
        checked={props.checked}
        disabled={props.disabled}
        aria-checked={props.checked}
        role="checkbox"
        aria-label={props.label ? undefined : props.id}
        onChange={toggle}
        onKeyDown={handleKeyDown}
        className="fp-checkbox"
        style={{
          width: "16px",
          height: "16px",
          accentColor: "var(--color-accent)",
          cursor: props.disabled ? "not-allowed" : "pointer",
        }}
      />
      {props.label ? (
        <label
          htmlFor={props.id}
          style={{ fontSize: "14px", cursor: props.disabled ? "not-allowed" : "pointer", overflowWrap: "anywhere", maxWidth: "100%", wordBreak: "break-word" }}
        >
          {props.label}
        </label>
      ) : null}
    </div>
  );
}
