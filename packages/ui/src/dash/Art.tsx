// The spot illustrations of the dashboard kit: inline SVG, currentColor and the
// accent only. Binds product-ui.spec.md section 12.6.
import * as React from "react";
import type { ArtName } from "./types";

const SCENES: Record<ArtName, React.ReactNode> = {
  "empty-tray": (
    <>
      <path d="M24 62v26a6 6 0 0 0 6 6h60a6 6 0 0 0 6-6V62" />
      <path d="M24 62l8-14h56l8 14" />
      <path d="M48 80h24" />
      <circle cx="60" cy="28" r="9" fill="var(--k-accent)" stroke="none" />
      <path d="M60 42v6" strokeDasharray="2 5" />
    </>
  ),
  "locked-drawer": (
    <>
      <rect x="22" y="34" width="76" height="54" rx="8" />
      <path d="M48 48h24" />
      <circle cx="60" cy="66" r="6" fill="var(--k-accent)" stroke="none" />
      <path d="M57 70l-2 11h10l-2-11" fill="var(--k-accent)" stroke="none" />
      <path d="M30 100h60" />
    </>
  ),
  "sync-orbit": (
    <>
      <path d="M30 60a30 30 0 0 1 52-20" />
      <path d="M82 40l2-12M82 40l-12 2" />
      <path d="M90 60a30 30 0 0 1-52 20" />
      <path d="M38 80l-2 12M38 80l12-2" />
      <circle cx="60" cy="60" r="8" fill="var(--k-accent)" stroke="none" />
    </>
  ),
  "capture-spark": (
    <>
      <rect x="28" y="40" width="60" height="46" rx="8" />
      <path d="M40 58h36M40 70h22" />
      <path d="M96 22v14M89 29h14" stroke="var(--k-accent)" />
      <circle cx="96" cy="29" r="2.5" fill="var(--k-accent)" stroke="none" />
    </>
  ),
  "no-results": (
    <>
      <circle cx="54" cy="54" r="22" />
      <path d="M71 71l20 20" />
      <circle cx="54" cy="54" r="5" fill="var(--k-accent)" stroke="none" />
      <path d="M26 98h60" />
    </>
  ),
};

export interface ArtProps {
  name: ArtName;
  size?: number;
  title?: string;
}

export function Art(props: ArtProps): JSX.Element {
  const { name, size = 120, title } = props;
  return (
    <svg
      data-art={name}
      viewBox="0 0 120 120"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={title === undefined ? undefined : "img"}
      aria-hidden={title === undefined ? "true" : undefined}
    >
      {title === undefined ? null : <title>{title}</title>}
      {SCENES[name]}
    </svg>
  );
}
