"use client";
import * as React from "react";

type BreadcrumbsProps = {
  items: { label: string; href?: string }[];
};

export function Breadcrumbs(props: BreadcrumbsProps): JSX.Element {
  return (
    <nav aria-label="Breadcrumb" data-testid="breadcrumbs">
      <ol
        style={{
          display: "flex",
          gap: "8px",
          listStyle: "none",
          margin: 0,
          padding: 0,
          flexWrap: "wrap",
          overflowWrap: "anywhere",
          maxWidth: "100%",
        }}
      >
        {props.items.map((item, idx) => {
          const isLast = idx === props.items.length - 1;
          return (
            <li
              key={`${item.label}-${idx}`}
              style={{ display: "flex", alignItems: "center", gap: "8px", overflowWrap: "anywhere", maxWidth: "100%" }}
            >
              {item.href && !isLast ? (
                <a
                  href={item.href}
                  style={{ color: "var(--color-accent)", textDecoration: "none", overflowWrap: "anywhere", maxWidth: "100%", wordBreak: "break-word" }}
                >
                  {item.label}
                </a>
              ) : (
                <span
                  aria-current={isLast ? "page" : undefined}
                  style={{ color: isLast ? "var(--color-fg)" : "var(--color-muted)", fontWeight: isLast ? 600 : 400, overflowWrap: "anywhere", maxWidth: "100%", wordBreak: "break-word" }}
                >
                  {item.label}
                </span>
              )}
              {!isLast ? <span aria-hidden="true" style={{ color: "var(--color-border)" }}>/</span> : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
