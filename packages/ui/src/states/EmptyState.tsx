"use client";
import * as React from "react";
import { Button } from "../primitives/Button.js";

type EmptyStateProps = {
  title: string;
  description: string;
  action?: { label: string; onClick: () => void };
  icon?: React.ReactNode;
};

export function EmptyState(props: EmptyStateProps): JSX.Element {
  const { title, description, action, icon } = props;
  const truncatedTitle = title && title.length > 5000 ? title.slice(0, 5000) + "..." : title;
  const titleFull = title && title.length > 5000 ? title : undefined;
  const truncatedDesc = description && description.length > 5000 ? description.slice(0, 5000) + "..." : description;
  const descFull = description && description.length > 5000 ? description : undefined;
  return (
    <div
      data-testid="empty-state"
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "8px",
        padding: "24px",
        textAlign: "center",
        overflowWrap: "anywhere",
        maxWidth: "100%",
        wordBreak: "break-word",
      }}
    >
      {icon ? <div aria-hidden="true">{icon}</div> : null}
      <h3
        style={{ margin: 0, fontSize: "16px", fontWeight: 600, overflowWrap: "anywhere", maxWidth: "100%" }}
        title={titleFull}
      >
        {truncatedTitle || "No data"}
      </h3>
      {/*
        `--color-muted` is a *surface* token (#F4F4F5 on white): used as a text colour it
        fails WCAG AA contrast in both themes (`CAT-08`, `UIK-N2`). The muted-text recipe
        used everywhere else in the kit is the foreground token at reduced opacity.
      */}
      <p
        style={{ margin: 0, fontSize: "14px", color: "var(--color-fg)", opacity: 0.75, overflowWrap: "anywhere", maxWidth: "100%" }}
        title={descFull}
      >
        {truncatedDesc}
      </p>
      {action ? (
        <Button variant="primary" onClick={action.onClick}>
          {action.label}
        </Button>
      ) : null}
    </div>
  );
}
