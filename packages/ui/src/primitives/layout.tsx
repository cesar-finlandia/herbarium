"use client";
import * as React from "react";
import { tokens } from "../tokens.js";

const hostileStyle: React.CSSProperties = {
  overflowWrap: "anywhere",
  maxWidth: "100%",
  wordBreak: "break-word",
};

const focusRingStyle = `
  .fp-focus-ring:focus-visible { outline: 2px solid var(--color-accent, #0A7C6E); outline-offset: 2px; }
`;

function injectFocusStyle() {
  if (typeof document === "undefined") return;
  if (document.getElementById("fp-focus-ring-layout")) return;
  const s = document.createElement("style");
  s.id = "fp-focus-ring-layout";
  s.textContent = focusRingStyle;
  document.head.appendChild(s);
}

export function Container(props: { children?: React.ReactNode; maxWidth?: "sm" | "md" | "lg" | "xl" | "full"; padding?: keyof typeof tokens.spacing; className?: string; style?: React.CSSProperties }): JSX.Element {
  if (typeof document !== "undefined") injectFocusStyle();
  const maxWidthMap: Record<string, string> = { sm: "640px", md: "768px", lg: "1024px", xl: "1280px", full: "100%" };
  const pad = props.padding ? tokens.spacing[props.padding] : tokens.spacing["4"];
  return (
    <div
      data-testid="container"
      className={props.className}
      style={{
        maxWidth: maxWidthMap[props.maxWidth ?? "lg"],
        marginLeft: "auto",
        marginRight: "auto",
        paddingLeft: pad,
        paddingRight: pad,
        width: "100%",
        borderRadius: tokens.radius.md,
        ...hostileStyle,
        ...props.style,
      }}
    >
      {props.children}
    </div>
  );
}

export function Grid(props: { children?: React.ReactNode; cols?: number; gap?: keyof typeof tokens.spacing; className?: string; style?: React.CSSProperties }): JSX.Element {
  const gap = props.gap ? tokens.spacing[props.gap] : tokens.spacing["4"];
  return (
    <div
      data-testid="grid"
      className={props.className}
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${props.cols ?? 2}, minmax(0, 1fr))`,
        gap,
        borderRadius: tokens.radius.md,
        ...hostileStyle,
        ...props.style,
      }}
    >
      {props.children}
    </div>
  );
}

export function Stack(props: { children?: React.ReactNode; direction?: "vertical" | "horizontal"; gap?: keyof typeof tokens.spacing; align?: string; justify?: string; className?: string; style?: React.CSSProperties }): JSX.Element {
  const gap = props.gap ? tokens.spacing[props.gap] : tokens.spacing["4"];
  const isVertical = (props.direction ?? "vertical") === "vertical";
  return (
    <div
      data-testid="stack"
      className={props.className}
      style={{
        display: "flex",
        flexDirection: isVertical ? "column" : "row",
        gap,
        alignItems: props.align,
        justifyContent: props.justify,
        borderRadius: tokens.radius.md,
        ...hostileStyle,
        ...props.style,
      }}
    >
      {props.children}
    </div>
  );
}
