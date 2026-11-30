"use client";
import * as React from "react";

type BadgeProps = {
  children: React.ReactNode;
  variant?: "default" | "success" | "warning" | "danger" | "info";
  size?: "sm" | "md";
};

const variantClass: Record<string, string> = {
  default: "badge badge-default",
  success: "badge badge-success",
  warning: "badge badge-warning",
  danger: "badge badge-danger",
  info: "badge badge-info",
};

const variantStyles: Record<string, React.CSSProperties> = {
  default: { background: "var(--color-muted, #ede9e0)", color: "var(--color-fg, #1c1a17)", border: "1px solid var(--color-border, #d8d3c8)" },
  success: { background: "#dcfce7", color: "#166534", border: "1px solid #86efac" },
  warning: { background: "#fef9c3", color: "#854d0e", border: "1px solid #fde047" },
  danger: { background: "#fee2e2", color: "#991b1b", border: "1px solid #fca5a5" },
  info: { background: "#dbeafe", color: "#1e40af", border: "1px solid #93c5fd" },
};

const variantAriaPrefix: Record<string, string> = {
  default: "default",
  success: "success",
  warning: "warning",
  danger: "danger",
  info: "info",
};

export function Badge(props: BadgeProps): JSX.Element {
  const variant = props.variant ?? "default";
  const size = props.size ?? "md";
  const textContent = typeof props.children === "string" ? props.children : "";
  const ariaLabel = textContent ? `${variantAriaPrefix[variant]}: ${textContent}` : `${variantAriaPrefix[variant]}`;
  return (
    <span
      className={variantClass[variant]}
      aria-label={ariaLabel}
      data-variant={variant}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "4px",
        padding: size === "sm" ? "2px 6px" : "4px 8px",
        borderRadius: "9999px",
        fontSize: size === "sm" ? "12px" : "14px",
        fontWeight: 500,
        overflowWrap: "anywhere",
        maxWidth: "100%",
        wordBreak: "break-word",
        ...variantStyles[variant],
      }}
    >
      {/* Add non-color signal: icon prefix for warning/danger/success/info */}
      {variant === "success" ? <span aria-hidden="true">✓</span> : null}
      {variant === "warning" ? <span aria-hidden="true">⚠</span> : null}
      {variant === "danger" ? <span aria-hidden="true">✕</span> : null}
      {variant === "info" ? <span aria-hidden="true">ℹ</span> : null}
      <span style={{ overflowWrap: "anywhere", maxWidth: "100%" }}>{props.children}</span>
    </span>
  );
}
