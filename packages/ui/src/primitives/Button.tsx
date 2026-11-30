"use client";
import * as React from "react";

type ButtonProps = {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  disabled?: boolean;
  loading?: boolean;
  type?: "button" | "submit" | "reset";
  onClick?: () => void;
  children: React.ReactNode;
  "aria-label"?: string;
};

type IconButtonProps = {
  icon: React.ReactNode;
  label: string;
  variant?: "primary" | "secondary" | "ghost";
  size?: "sm" | "md" | "lg";
  disabled?: boolean;
  onClick?: () => void;
};

// Theme tokens come from the host app (`--color-*`). Every var carries a
// light last-resort fallback so a host that defines no tokens still renders a
// usable button instead of an invisible one (login-kit contract, DP-LOGIN-UI).
const variantStyles: Record<string, React.CSSProperties> = {
  primary: { background: "var(--color-accent, #0A7C6E)", color: "var(--color-accent-contrast, #ffffff)", border: "1px solid var(--color-accent, #0A7C6E)" },
  secondary: { background: "var(--color-bg, #ffffff)", color: "var(--color-fg, #1c1a17)", border: "1px solid var(--color-border, #d8d3c8)" },
  ghost: { background: "transparent", color: "var(--color-fg, #1c1a17)", border: "1px solid transparent" },
  danger: { background: "var(--color-danger, #b33835)", color: "#FFFFFF", border: "1px solid var(--color-danger, #b33835)" },
};

const sizeStyles: Record<string, React.CSSProperties> = {
  sm: { padding: "4px 8px", fontSize: "12px", height: "28px" },
  md: { padding: "8px 16px", fontSize: "14px", height: "36px" },
  lg: { padding: "12px 24px", fontSize: "16px", height: "44px" },
};

const focusRingCss = `.fp-btn:focus-visible{outline:2px solid var(--color-accent, #0A7C6E);outline-offset:2px}`;

function ensureFocusStyle() {
  if (typeof document === "undefined") return;
  if (document.getElementById("fp-btn-focus")) return;
  const s = document.createElement("style");
  s.id = "fp-btn-focus";
  s.textContent = focusRingCss;
  document.head.appendChild(s);
}

export function Button(props: ButtonProps): JSX.Element {
  if (typeof document !== "undefined") ensureFocusStyle();
  const variant = props.variant ?? "primary";
  const size = props.size ?? "md";
  const disabled = props.disabled || props.loading;
  const type = props.type ?? "button";
  return (
    <button
      type={type}
      disabled={!!disabled}
      aria-busy={props.loading ? true : undefined}
      aria-label={props["aria-label"]}
      aria-disabled={disabled ? true : undefined}
      onClick={props.onClick}
      className="fp-btn"
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: "8px",
        borderRadius: "8px",
        fontWeight: 500,
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.6 : 1,
        overflowWrap: "anywhere",
        maxWidth: "100%",
        wordBreak: "break-word",
        ...variantStyles[variant],
        ...sizeStyles[size],
      }}
    >
      {props.loading ? (
        <span aria-hidden="true" style={{ display: "inline-flex", alignItems: "center" }}>
          <span
            style={{
              width: "12px",
              height: "12px",
              border: "2px solid currentColor",
              borderTopColor: "transparent",
              borderRadius: "50%",
              display: "inline-block",
              animation: "spin 0.6s linear infinite",
            }}
          />
        </span>
      ) : null}
      <span style={{ overflowWrap: "anywhere", maxWidth: "100%" }}>{props.children}</span>
    </button>
  );
}

export function IconButton(props: IconButtonProps): JSX.Element {
  if (typeof document !== "undefined") ensureFocusStyle();
  const variant = props.variant ?? "ghost";
  const size = props.size ?? "md";
  const sizeDim: Record<string, string> = { sm: "28px", md: "36px", lg: "44px" };
  return (
    <button
      type="button"
      disabled={!!props.disabled}
      aria-label={props.label}
      onClick={props.onClick}
      className="fp-btn"
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: sizeDim[size],
        height: sizeDim[size],
        borderRadius: "8px",
        cursor: props.disabled ? "not-allowed" : "pointer",
        opacity: props.disabled ? 0.6 : 1,
        ...variantStyles[variant],
      }}
    >
      {props.icon}
    </button>
  );
}
