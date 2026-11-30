// The drawn charts of the dashboard kit. Binds product-ui.spec.md section 12.2.
// No chart library: the marks are SVG, the motion is CSS on the marks.
"use client";
import * as React from "react";
import type { Tone } from "./types";
import { usePrefersReducedMotion } from "./motion";
import { useChartBox } from "./measure";

export const TONE_VARS: Record<Tone, string> = {
  accent: "var(--k-accent)",
  success: "var(--k-success)",
  warning: "var(--k-warning)",
  danger: "var(--k-danger)",
  degraded: "var(--k-degraded)",
  neutral: "var(--k-chart-1)",
};

export function toneStyle(tone?: Tone): React.CSSProperties | undefined {
  return tone === undefined ? undefined : ({ "--tone": TONE_VARS[tone] } as React.CSSProperties);
}

export interface SparklineProps {
  values: number[];
  label: string;
  tone?: Tone;
  /** A CSS height for the line; by default it fills the space its parent gives it. */
  height?: number;
}

export function Sparkline(props: SparklineProps): JSX.Element {
  const { values, label, tone, height } = props;
  const reduced = usePrefersReducedMotion();
  const [ref, box] = useChartBox("spark");
  const w = box.w;
  const h = box.h;
  const pad = 4;
  const n = values.length;
  const min = n === 0 ? 0 : Math.min(...values);
  const max = n === 0 ? 0 : Math.max(...values);
  const span = max - min;

  const xAt = (index: number): number => (n <= 1 ? w / 2 : pad + (index * (w - pad * 2)) / (n - 1));
  const yAt = (value: number): number => (span === 0 ? h / 2 : h - pad - ((value - min) / span) * Math.max(0, h - pad * 2));

  let line = `M ${pad} ${(h / 2).toFixed(2)} L ${w - pad} ${(h / 2).toFixed(2)}`;
  let area = `${line} L ${w - pad} ${h - pad} L ${pad} ${h - pad} Z`;
  let lastX = w - pad;
  let lastY = h / 2;
  if (n >= 2) {
    line = values.map((value, index) => `${index === 0 ? "M" : "L"} ${xAt(index).toFixed(2)} ${yAt(value).toFixed(2)}`).join(" ");
    lastX = xAt(n - 1);
    lastY = yAt(values[n - 1] ?? 0);
    area = `${line} L ${lastX.toFixed(2)} ${(h - pad).toFixed(2)} L ${xAt(0).toFixed(2)} ${(h - pad).toFixed(2)} Z`;
  }
  const drawClass = reduced ? "dash-spark-line" : "dash-spark-line dash-draw";
  return (
    <svg
      ref={ref}
      data-chart="spark"
      role="img"
      aria-label={label}
      viewBox={`0 0 ${w} ${h}`}
      style={{ ...(toneStyle(tone) ?? {}), ...(height === undefined ? {} : { height }) }}
    >
      <path key={values.join(",")} className="dash-spark-area" d={area} />
      <path key={values.join(",") + "-line"} className={drawClass} d={line} pathLength={1} />
      <circle className="dash-spark-dot" cx={lastX} cy={lastY} r={3.5} />
      <circle className="dash-spark-ring" cx={lastX} cy={lastY} r={5.5} />
    </svg>
  );
}
