// Usage, quota and completion bars, plain and segmented.
// Binds product-ui.spec.md section 12.2.
"use client";
import * as React from "react";
import { formatNumber } from "./format";

export interface ProgressBarProps {
  label: string;
  value: number;
  max: number;
  format?: (n: number) => string;
  unit?: string;
}

export function ProgressBar(props: ProgressBarProps): JSX.Element {
  const { label, value, max, format, unit } = props;
  const fmt = format ?? formatNumber;
  const ratio = max <= 0 ? 0 : Math.min(1, Math.max(0, value / max));
  const tone = ratio >= 1 ? "danger" : ratio >= 0.8 ? "warning" : "accent";
  return (
    <div className="dash-progress" data-tone={tone}>
      <div className="dash-progress-row">
        <span>{label}</span>
        <span>{`${fmt(value)} of ${fmt(max)}${unit ?? ""}`}</span>
      </div>
      <div
        className="dash-progress-track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-label={label}
      >
        <div className="dash-progress-fill" key={`${value}-${max}`} style={{ "--p": ratio } as React.CSSProperties} />
      </div>
    </div>
  );
}

export interface Segment {
  label: string;
  value: number;
  tone: 1 | 2 | 3 | 4 | 5 | 6;
}

export interface SegmentedBarProps {
  segments: Segment[];
  label: string;
}

export function SegmentedBar(props: SegmentedBarProps): JSX.Element {
  const { segments, label } = props;
  const shown = segments.filter((segment) => segment.value !== 0);
  const toneOf = (segment: Segment): string => `var(--k-chart-${segment.tone})`;
  return (
    <div className="dash-progress">
      <div className="dash-progress-row">
        <span>{label}</span>
      </div>
      <div className="dash-segments">
        {shown.map((segment) => (
          <span
            key={segment.label}
            className="dash-segment"
            style={{ "--tone": toneOf(segment), "--v": segment.value } as React.CSSProperties}
          />
        ))}
      </div>
      <ul className="dash-legend">
        {shown.map((segment) => (
          <li key={segment.label} style={{ "--tone": toneOf(segment) } as React.CSSProperties}>
            <i />
            <span>{segment.label}</span>
            <span>{formatNumber(segment.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
