// The widget shell: every instrument of the dashboard is a Widget.
// Binds product-ui.spec.md section 12.2 and 12.3. Never drawn by a product.
"use client";
import * as React from "react";
import type { ArtName, WidgetState, WidgetType } from "./types";
import type { DashIconName } from "./icons.generated";
import { Icon } from "./Icon";
import { Art } from "./Art";

export interface WidgetEmpty {
  art: ArtName;
  text: string;
  action?: React.ReactNode;
}

export interface WidgetProps {
  id: string;
  type: WidgetType;
  title: string;
  icon: DashIconName;
  cols?: { wide?: number; medium?: number };
  rows?: number;
  help?: React.ReactNode;
  /** Region id for the help button (e.g. `dash-ov-metrics`): the title carries `data-help-anchor` and `{help}` renders next to it. */
  helpRegion?: string;
  action?: React.ReactNode;
  footer?: React.ReactNode;
  state?: WidgetState;
  skeleton?: "block" | "line" | "chart";
  empty?: WidgetEmpty;
  error?: React.ReactNode;
  interactive?: boolean;
  children?: React.ReactNode;
}

export function EmptyState(props: WidgetEmpty): JSX.Element {
  const { art, text, action } = props;
  return (
    <div className="dash-empty" data-empty>
      <Art name={art} size={112} />
      <p className="dash-empty-text">{text}</p>
      {action}
    </div>
  );
}

export function Skeleton(props: { variant?: "block" | "line" | "chart"; height?: number }): JSX.Element {
  const { variant = "block", height } = props;
  return (
    <div
      className="dash-skeleton"
      data-skeleton
      data-variant={variant}
      aria-hidden="true"
      style={height === undefined ? undefined : { height }}
    />
  );
}

export function Bento(props: { children: React.ReactNode; className?: string }): JSX.Element {
  const { children, className } = props;
  return <div className={className === undefined ? "dash-bento" : "dash-bento " + className}>{children}</div>;
}

/** True inside a widget body: whatever a product renders there is content of the widget,
 *  not a second card (identity plan section 6B; POLISH-UI item 3). */
const WidgetSlot = React.createContext(false);

export function useInWidgetSlot(): boolean {
  return React.useContext(WidgetSlot);
}

export function Widget(props: WidgetProps): JSX.Element {
  const {
    id, type, title, icon, cols, rows = 1, help, helpRegion, action, footer,
    state = "ready", skeleton = "block", empty, error, interactive, children,
  } = props;
  const wide = cols?.wide ?? 4;
  const medium = cols?.medium ?? 6;
  let body: React.ReactNode;
  if (state === "loading") {
    body = <Skeleton variant={skeleton} />;
  } else if (state === "empty") {
    body = empty === undefined ? children : <EmptyState {...empty} />;
  } else if (state === "error") {
    body = error;
  } else if (state === "degraded") {
    body = (
      <>
        <span className="dash-degraded-chip">Last known</span>
        <div data-dimmed>{children}</div>
      </>
    );
  } else {
    body = children;
  }
  return (
    <section
      className="dash-widget"
      data-surface="widget"
      data-widget={type}
      data-result-region={id}
      data-state={state}
      data-interactive={interactive === false ? undefined : ""}
      style={{ "--c-wide": wide, "--c-med": medium, "--rows": rows } as React.CSSProperties}
    >
      <header className="dash-widget-head" data-widget-head>
        <span className="dash-plate">
          <Icon name={icon} size={20} />
        </span>
        <span className="dash-title-group">
          <h2 className="dash-widget-title" data-help-anchor={helpRegion}>{title}</h2>
          {help}
        </span>
        <span className="dash-spacer" />
        {action}
      </header>
      <div className="dash-widget-body">
        <WidgetSlot.Provider value={true}>{body}</WidgetSlot.Provider>
      </div>
      {footer === undefined ? null : <footer className="dash-widget-foot">{footer}</footer>}
    </section>
  );
}

export interface WidgetBoundaryProps {
  title?: string;
  children: React.ReactNode;
}

interface WidgetBoundaryState {
  failed: boolean;
}

export class WidgetBoundary extends React.Component<WidgetBoundaryProps, WidgetBoundaryState> {
  constructor(props: WidgetBoundaryProps) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError(): WidgetBoundaryState {
    return { failed: true };
  }

  componentDidCatch(): void {
    // The callout below is shown; the rest of the route stays.
  }

  render(): React.ReactNode {
    if (this.state.failed) {
      return (
        <div role="alert" data-message data-tone="degraded" className="dash-boundary">
          <strong>{`Couldn't show ${this.props.title ?? "this widget"}.`}</strong>
          <p>Your data is safe. Reload the page to try again.</p>
        </div>
      );
    }
    return this.props.children;
  }
}
