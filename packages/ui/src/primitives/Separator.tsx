"use client";
import * as React from "react";

type SeparatorProps = {
  orientation?: "horizontal" | "vertical";
};

export function Separator(props: SeparatorProps): JSX.Element {
  const orientation = props.orientation ?? "horizontal";
  if (orientation === "vertical") {
    return (
      <div
        role="separator"
        aria-orientation="vertical"
        data-orientation="vertical"
        style={{
          width: "1px",
          height: "100%",
          minHeight: "16px",
          background: "var(--color-border)",
          alignSelf: "stretch",
        }}
      />
    );
  }
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      data-orientation="horizontal"
      style={{
        height: "1px",
        width: "100%",
        background: "var(--color-border)",
      }}
    />
  );
}
