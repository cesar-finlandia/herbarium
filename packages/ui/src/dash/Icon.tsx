// The one icon set of the dashboard kit: 24 px grid, 1.75 stroke, round caps.
// Binds product-ui.spec.md section 12.6. An unknown id resolves to "dot".
import * as React from "react";
import { DASH_ICON_NODES, type DashIconName } from "./icons.generated";

export interface IconProps {
  name: DashIconName | string;
  size?: 16 | 20 | 24;
  strokeWidth?: number;
  title?: string;
  className?: string;
}

export function Icon(props: IconProps): JSX.Element {
  const { name, size = 24, strokeWidth, title, className } = props;
  const nodes = DASH_ICON_NODES as Record<string, string>;
  const resolved = Object.prototype.hasOwnProperty.call(nodes, name) ? (name as DashIconName) : "dot";
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth ?? 1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      data-icon-name={resolved}
      role={title === undefined ? undefined : "img"}
      aria-hidden={title === undefined ? "true" : undefined}
      focusable="false"
    >
      {title === undefined ? null : <title>{title}</title>}
      <g dangerouslySetInnerHTML={{ __html: nodes[resolved] ?? "" }} />
    </svg>
  );
}
