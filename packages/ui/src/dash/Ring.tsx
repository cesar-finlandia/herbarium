// The progress ring: progress to a goal with the value in the centre.
// Binds product-ui.spec.md section 12.2.
"use client";
import * as React from "react";
import type { Tone } from "./types";
import { toneStyle } from "./Sparkline";

/** The share of a goal that is done, as a whole percent: the centre of a ring. */
export function ringPercent(value: number, max: number): number {
  return max <= 0 ? 0 : Math.round((value / max) * 100);
}

export interface RingProps {
  value: number;
  max: number;
  label: string;
  size?: number;
  stroke?: number;
  tone?: Tone;
  children?: React.ReactNode;
}

export function Ring(props: RingProps): JSX.Element {
  const { value, max, label, size = 180, stroke = 14, tone, children } = props;
  const ratio = max <= 0 ? 0 : Math.min(1, Math.max(0, value / max));
  return (
    <div
      className="dash-ring"
      style={{ width: size, height: size, "--sw": stroke, ...(toneStyle(tone) ?? {}) } as React.CSSProperties}
    >
      <svg data-chart viewBox="0 0 100 100" role="img" aria-label={label}>
        <circle className="dash-ring-track" r="42" cx="50" cy="50" />
        <circle className="dash-ring-arc" key={`${value}-${max}`} r="42" cx="50" cy="50" pathLength={1} style={{ "--p": ratio } as React.CSSProperties} />
      </svg>
      <div className="dash-ring-center">{children}</div>
    </div>
  );
}
