"use client";
import * as React from "react";

type SkeletonProps = {
  width?: string;
  height?: string;
  rounded?: boolean;
};

export function Skeleton(props: SkeletonProps): JSX.Element {
  return (
    <div
      data-testid="skeleton"
      role="status"
      aria-label="Loading"
      style={{
        width: props.width ?? "100%",
        height: props.height ?? "16px",
        borderRadius: props.rounded ? "9999px" : "4px",
        background: "var(--color-muted)",
        animation: "pulse 1.5s ease-in-out infinite",
        overflowWrap: "anywhere",
        maxWidth: "100%",
      }}
    />
  );
}
