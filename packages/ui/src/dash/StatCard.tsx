// The KPI card: one number with its direction and a 14-point sparkline.
// Binds product-ui.spec.md section 12.2.
"use client";
import * as React from "react";
import type { WidgetState } from "./types";
import type { DashIconName } from "./icons.generated";
import { Widget, type WidgetEmpty } from "./Widget";
import { CountUp } from "./CountUp";
import { Delta } from "./Delta";
import { Sparkline } from "./Sparkline";

export interface StatCardProps {
  id: string;
  label: string;
  icon: DashIconName;
  value: number;
  previous?: number;
  series: number[];
  format?: (n: number) => string;
  help?: React.ReactNode;
  /** Region id for the help button (e.g. `dash-pr-bugs`): the title carries `data-help-anchor` and `{help}` renders next to it. */
  helpRegion?: string;
  state?: WidgetState;
  empty?: WidgetEmpty;
  error?: React.ReactNode;
  onOpen?: () => void;
}

export function StatCard(props: StatCardProps): JSX.Element {
  const { id, label, icon, value, previous, series, format, help, helpRegion, state, empty, error, onOpen } = props;
  const showDelta = previous !== undefined && previous !== 0;
  return (
    <Widget
      id={id}
      type="kpi"
      title={label}
      icon={icon}
      cols={{ wide: 3, medium: 3 }}
      help={help}
      helpRegion={helpRegion}
      state={state}
      empty={empty}
      error={error}
      interactive={onOpen !== undefined}
    >
      <CountUp size="s" value={value} format={format} />
      {showDelta ? <Delta value={((value - previous) / previous) * 100} label="versus the previous period" /> : null}
      <Sparkline values={series} label={`${label} over the last ${series.length} days`} />
    </Widget>
  );
}
