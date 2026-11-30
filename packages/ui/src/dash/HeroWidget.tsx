// The hero widget: the route's headline metric with a ring or a trend.
// Binds product-ui.spec.md section 12.2.
"use client";
import * as React from "react";
import type { WidgetState } from "./types";
import type { DashIconName } from "./icons.generated";
import { Widget, type WidgetEmpty } from "./Widget";
import { CountUp } from "./CountUp";
import { Ring, ringPercent } from "./Ring";
import { Sparkline } from "./Sparkline";

export interface HeroWidgetProps {
  id: string;
  title: string;
  icon: DashIconName;
  value: number;
  format?: (n: number) => string;
  unit?: string;
  context: string;
  ring?: { value: number; max: number; label: string };
  series?: number[];
  seriesLabel?: string;
  help?: React.ReactNode;
  /** Region id for the help button (e.g. `dash-ov-hero`): the title carries `data-help-anchor` and `{help}` renders next to it. */
  helpRegion?: string;
  action?: React.ReactNode;
  state?: WidgetState;
  empty?: WidgetEmpty;
  error?: React.ReactNode;
  children?: React.ReactNode;
}

export function HeroWidget(props: HeroWidgetProps): JSX.Element {
  const {
    id, title, icon, value, format, unit, context, ring, series, seriesLabel,
    help, helpRegion, action, state, empty, error, children,
  } = props;
  return (
    <Widget
      id={id}
      type="hero"
      title={title}
      icon={icon}
      cols={{ wide: 8, medium: 6 }}
      rows={2}
      help={help}
      helpRegion={helpRegion}
      action={action}
      state={state}
      empty={empty}
      error={error}
    >
      <div className="dash-hero-body">
        <div className="dash-hero-main">
          <CountUp heroMetric size="l" value={value} format={format} unit={unit} />
          <p className="dash-hero-context">{context}</p>
          {series === undefined ? null : <Sparkline values={series} label={seriesLabel ?? title} />}
        </div>
        {ring === undefined ? null : (
          <Ring value={ring.value} max={ring.max} label={ring.label}>
            <CountUp size="m" value={ringPercent(ring.value, ring.max)} unit="%" />
          </Ring>
        )}
      </div>
      {children}
    </Widget>
  );
}
