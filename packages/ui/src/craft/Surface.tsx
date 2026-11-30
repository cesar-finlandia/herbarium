// The object-like surface: panel, card and inset with border and elevation.
// Binds product-ui.spec.md section 5 (surfaces).
import * as React from "react";

export type SurfaceKind = "panel" | "card" | "inset";

export interface SurfaceProps {
  kind: SurfaceKind;
  as?: "div" | "section" | "article";
  className?: string;
  children: React.ReactNode;
}

export function Surface(props: SurfaceProps): JSX.Element {
  const { kind, as = "div", className, children } = props;
  const Tag = as;
  const cls = ["k-surface", `k-surface-${kind}`, className].filter(Boolean).join(" ");
  return (
    <Tag data-surface={kind} className={cls}>
      {children}
    </Tag>
  );
}
