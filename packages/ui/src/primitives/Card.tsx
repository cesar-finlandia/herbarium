"use client";
import * as React from "react";
import { tokens } from "../tokens.js";

type CardProps = {
  children: React.ReactNode;
  padding?: "none" | "sm" | "md" | "lg";
  elevated?: boolean;
};

const paddingMap: Record<string, string> = {
  none: "0",
  sm: tokens.spacing["2"],
  md: tokens.spacing["4"],
  lg: tokens.spacing["6"],
};

export function Card(props: CardProps): JSX.Element {
  const padding = paddingMap[props.padding ?? "md"];
  const elevated = props.elevated ?? false;
  return (
    <div
      data-testid="card"
      style={{
        padding,
        borderRadius: tokens.radius.md,
        background: "var(--color-bg)",
        border: "1px solid var(--color-border)",
        boxShadow: elevated ? tokens.elevation.md : "none",
        overflowWrap: "anywhere",
        maxWidth: "100%",
        wordBreak: "break-word",
      }}
    >
      {props.children}
    </div>
  );
}
