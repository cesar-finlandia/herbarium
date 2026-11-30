"use client";
import * as React from "react";
import { tokens } from "../tokens.js";

type AvatarProps = {
  src?: string;
  alt?: string;
  fallback: string;
  size?: "sm" | "md" | "lg";
};

const sizeMap: Record<string, string> = {
  sm: "32px",
  md: "40px",
  lg: "48px",
};

export function Avatar(props: AvatarProps): JSX.Element {
  const size = sizeMap[props.size ?? "md"];
  const [imgError, setImgError] = React.useState(false);
  const showImg = props.src && !imgError;
  const initials = props.fallback.slice(0, 2).toUpperCase();
  const truncatedFallback = initials.length > 0 ? initials : "?";
  return (
    <div
      data-testid="avatar"
      style={{
        width: size,
        height: size,
        borderRadius: tokens.radius.full,
        background: "var(--color-muted)",
        color: "var(--color-fg)",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: props.size === "sm" ? "12px" : props.size === "lg" ? "16px" : "14px",
        fontWeight: 600,
        overflow: "hidden",
        flexShrink: 0,
        border: "1px solid var(--color-border)",
        overflowWrap: "anywhere",
      }}
    >
      {showImg ? (
        <img
          src={props.src}
          alt={props.alt ?? props.fallback}
          onError={() => setImgError(true)}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      ) : (
        <span aria-label={props.alt ?? props.fallback} style={{ overflowWrap: "anywhere" }}>
          {truncatedFallback}
        </span>
      )}
    </div>
  );
}
