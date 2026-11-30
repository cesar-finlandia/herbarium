// The status widget: health or sync, with a live dot and one action.
// Binds product-ui.spec.md section 12.2.
"use client";
import * as React from "react";
import type { ArtName, LiveState, WidgetState } from "./types";
import type { DashIconName } from "./icons.generated";
import { Widget, type WidgetEmpty } from "./Widget";
import { LiveDot } from "./LiveDot";
import { Art } from "./Art";
import { CountUp } from "./CountUp";
import { relativeTime } from "./format";

export interface StatusWidgetProps {
  id: string;
  title: string;
  icon: DashIconName;
  state: LiveState;
  stateText: string;
  updatedAt?: string;
  now?: Date;
  detail?: React.ReactNode;
  action?: React.ReactNode;
  help?: React.ReactNode;
  /** Region id for the help button (e.g. `dash-rd-state`): the title carries `data-help-anchor` and `{help}` renders next to it. */
  helpRegion?: string;
  empty?: WidgetEmpty;
  art?: ArtName;
  count?: number;
}

export function StatusWidget(props: StatusWidgetProps): JSX.Element {
  const { id, title, icon, state, stateText, updatedAt, now, detail, action, help, helpRegion, empty, art, count } = props;
  const shellState: WidgetState = state === "degraded" ? "degraded" : "ready";
  return (
    <Widget
      id={id}
      type="status"
      title={title}
      icon={icon}
      cols={{ wide: 4, medium: 3 }}
      help={help}
      helpRegion={helpRegion}
      action={action}
      state={shellState}
      empty={empty}
    >
      <div className="dash-status">
        <LiveDot state={state} label={stateText} />
        <span className="dash-status-text">{stateText}</span>
        {updatedAt === undefined ? null : <span className="dash-status-time">{relativeTime(updatedAt, now)}</span>}
      </div>
      {art === undefined ? null : <Art name={art} size={72} />}
      {count === undefined ? null : <CountUp size="s" value={count} />}
      {detail}
    </Widget>
  );
}
