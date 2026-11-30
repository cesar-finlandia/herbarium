"use client";
import * as React from "react";

type RadioGroupProps = {
  value: string;
  onValueChange: (v: string) => void;
  options: { value: string; label: string }[];
  label?: string;
  id: string;
  disabled?: boolean;
};

const focusCss = `.fp-radio:focus-visible{outline:2px solid var(--color-accent);outline-offset:2px}`;
function ensureStyle() {
  if (typeof document === "undefined") return;
  if (document.getElementById("fp-radio-style")) return;
  const s = document.createElement("style");
  s.id = "fp-radio-style";
  s.textContent = focusCss;
  document.head.appendChild(s);
}

export function RadioGroup(props: RadioGroupProps): JSX.Element {
  if (typeof document !== "undefined") ensureStyle();
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const currentIdx = props.options.findIndex((o) => o.value === props.value);
      const delta = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : -1;
      const nextIdx = (currentIdx + delta + props.options.length) % props.options.length;
      const next = props.options[nextIdx];
      if (next && !props.disabled) {
        props.onValueChange(next.value);
        const el = document.getElementById(`${props.id}-${next.value}`);
        (el as HTMLElement)?.focus();
      }
    }
    if (e.key === " " || e.key === "Enter") {
      // Space/Enter activates focused radio via click, default handles
    }
  };
  return (
    <div>
      {props.label ? (
        <div id={`${props.id}-label`} style={{ fontSize: "14px", fontWeight: 500, marginBottom: "4px", overflowWrap: "anywhere", maxWidth: "100%", wordBreak: "break-word" }}>
          {props.label}
        </div>
      ) : null}
      <div
        role="radiogroup"
        id={props.id}
        aria-labelledby={props.label ? `${props.id}-label` : undefined}
        aria-disabled={props.disabled ? true : undefined}
        onKeyDown={handleKeyDown}
        style={{ display: "flex", flexDirection: "column", gap: "8px", overflowWrap: "anywhere", maxWidth: "100%" }}
      >
        {props.options.map((opt) => {
          const checked = opt.value === props.value;
          return (
            <div key={opt.value} style={{ display: "flex", alignItems: "center", gap: "8px", overflowWrap: "anywhere", maxWidth: "100%" }}>
              <input
                id={`${props.id}-${opt.value}`}
                type="radio"
                name={props.id}
                value={opt.value}
                checked={checked}
                disabled={props.disabled}
                aria-checked={checked}
                role="radio"
                tabIndex={checked ? 0 : -1}
                onChange={() => !props.disabled && props.onValueChange(opt.value)}
                className="fp-radio"
                style={{
                  width: "16px",
                  height: "16px",
                  accentColor: "var(--color-accent)",
                  cursor: props.disabled ? "not-allowed" : "pointer",
                }}
              />
              <label
                htmlFor={`${props.id}-${opt.value}`}
                style={{ fontSize: "14px", cursor: props.disabled ? "not-allowed" : "pointer", overflowWrap: "anywhere", maxWidth: "100%", wordBreak: "break-word" }}
              >
                {opt.label}
              </label>
            </div>
          );
        })}
      </div>
    </div>
  );
}
