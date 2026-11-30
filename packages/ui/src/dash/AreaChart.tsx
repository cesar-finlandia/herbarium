// The area chart: a trend over time with a hover and focus readout.
// Binds product-ui.spec.md section 12.2.
"use client";
import * as React from "react";
import type { SeriesPoint, Tone } from "./types";
import { usePrefersReducedMotion } from "./motion";
import { formatNumber } from "./format";
import { toneStyle } from "./Sparkline";
import { useChartBox } from "./measure";

export interface AreaChartProps {
  points: SeriesPoint[];
  label: string;
  tone?: Tone;
  format?: (n: number) => string;
  ticks?: number;
}

// A full instant would not fit under the axis: its month and day do.
const tickText = (label: string): string =>
  /^\d{4}-\d{2}-\d{2}T/.test(label) ? label.slice(5, 10) : label;

export function AreaChart(props: AreaChartProps): JSX.Element {
  const { points, label, tone, format, ticks = 5 } = props;
  const reduced = usePrefersReducedMotion();
  const gradientId = "dash-area-" + React.useId().replace(/[^a-zA-Z0-9]/g, "");
  const [ref, box] = useChartBox("area");
  const [focus, setFocus] = React.useState<number>(() => Math.max(0, points.length - 1));
  const n = points.length;
  const values = points.map((point) => point.value);
  const min = n === 0 ? 0 : Math.min(...values);
  const max = n === 0 ? 0 : Math.max(...values);
  const span = max - min;
  const fmt = format ?? formatNumber;

  // The value scale: min, middle and max of the data, right-aligned at the left of the plot.
  // The plot's left padding fits the longest formatted label, so the labels never clip.
  const mid = (min + max) / 2;
  const scaleValues = n === 0 ? [] : [max, mid, min];
  const scaleWidth = scaleValues.length === 0 ? 0 : Math.max(...scaleValues.map((v) => fmt(v).length)) * 7 + 16;
  // The chart draws at its own pixel size: 1 unit of the viewBox is 1 px.
  const w = box.w;
  const h = box.h;
  const X0 = n === 0 ? 8 : Math.min(8 + scaleWidth, Math.max(8, w - 60));
  const X1 = Math.max(X0 + 1, w - 12);
  const Y0 = Math.min(24, Math.round(h * 0.2));
  const Y1 = Math.max(Y0 + 1, h - 20);

  const xAt = (index: number): number => (n <= 1 ? (X0 + X1) / 2 : X0 + (index * (X1 - X0)) / (n - 1));
  const yAt = (value: number): number => (span === 0 ? (Y0 + Y1) / 2 : Y1 - ((value - min) / span) * (Y1 - Y0));

  const line = points.map((point, index) => `${index === 0 ? "M" : "L"} ${xAt(index).toFixed(1)} ${yAt(point.value).toFixed(1)}`).join(" ");
  const area = n === 0 ? "" : `${line} L ${xAt(n - 1).toFixed(1)} ${Y1} L ${xAt(0).toFixed(1)} ${Y1} Z`;
  const lastX = n === 0 ? X0 : xAt(n - 1);
  const lastY = n === 0 ? Y0 : yAt(values[n - 1] ?? 0);
  const index = Math.min(Math.max(focus, 0), Math.max(0, n - 1));
  const focused = n === 0 ? undefined : points[index];

  // The readout sits above the line; near the right edge it flips to the left of the dot.
  const readoutX = xAt(index);
  const flip = readoutX > w - 48;
  const valueY = Math.max(12, yAt(focused?.value ?? 0) - 12);
  const labelY = Math.max(11, valueY - 13);

  const onKeyDown = (event: React.KeyboardEvent<SVGSVGElement>): void => {
    if (event.key === "ArrowLeft") setFocus((i) => Math.max(0, i - 1));
    else if (event.key === "ArrowRight") setFocus((i) => Math.min(n - 1, i + 1));
    else if (event.key === "Home") setFocus(0);
    else if (event.key === "End") setFocus(n - 1);
    else return;
    event.preventDefault();
  };
  const onPointerMove = (event: React.PointerEvent<SVGSVGElement>): void => {
    if (n === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width === 0) return;
    const svgX = ((event.clientX - rect.left) / rect.width) * w;
    const ratio = (svgX - X0) / (X1 - X0);
    setFocus(Math.min(n - 1, Math.max(0, Math.round(ratio * (n - 1)))));
  };

  const tickCount = Math.max(2, Math.min(ticks, n));
  const tickIndexes: number[] = [];
  if (n > 0) {
    for (let i = 0; i < tickCount; i += 1) {
      tickIndexes.push(tickCount === 1 ? 0 : Math.round((i * (n - 1)) / (tickCount - 1)));
    }
  }
  const readoutText = focused === undefined ? label : `${label}: ${focused.label} ${fmt(focused.value)}`;
  const drawClass = reduced ? "dash-area-line" : "dash-area-line dash-draw";
  const tickY = h - 5;
  const tickAnchor = (x: number): "start" | "middle" | "end" => (x < 20 ? "start" : x > w - 20 ? "end" : "middle");

  return (
    <>
      <svg
        ref={ref}
        data-chart="area"
        role="img"
        aria-label={label}
        viewBox={`0 0 ${w} ${h}`}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPointerMove={onPointerMove}
        style={toneStyle(tone)}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--tone, var(--k-chart-1))" stopOpacity={0.22} />
            <stop offset="100%" stopColor="var(--tone, var(--k-chart-1))" stopOpacity={0} />
          </linearGradient>
        </defs>
        {scaleValues.map((v, i) => {
          const y = yAt(v);
          return <line key={`scale-${i}`} className="dash-grid" x1={X0} x2={X1} y1={y} y2={y} />;
        })}
        <path key={values.join(",")} className="dash-area-fill" d={area} fill={`url(#${gradientId})`} />
        <path key={values.join(",") + "-line"} className={drawClass} d={line} pathLength={1} />
        {n === 0 ? null : (
          <>
            <circle className="dash-area-dot" cx={lastX} cy={lastY} r={3.5} />
            <circle className="dash-area-ring" cx={lastX} cy={lastY} r={5.5} />
          </>
        )}
        {scaleValues.map((v, i) => {
          const y = yAt(v);
          return (
            <text key={`scale-label-${i}`} className="dash-tick" x={X0 - 8} y={y + 4} textAnchor="end">
              {fmt(v)}
            </text>
          );
        })}
        {tickIndexes.map((tickIndex, i) => {
          const x = xAt(tickIndex);
          return (
            <text key={`${tickIndex}-${i}`} className="dash-tick" x={x} y={tickY} textAnchor={tickAnchor(x)}>
              {tickText(points[tickIndex]?.label ?? "")}
            </text>
          );
        })}
        {focused === undefined ? null : (
          <g className="dash-readout">
            <line x1={readoutX} x2={readoutX} y1={Y0} y2={Y1} />
            <circle cx={readoutX} cy={yAt(focused.value)} r={3.5} fill="var(--tone, var(--k-chart-1))" />
            <text className="dash-tick" x={readoutX + (flip ? -8 : 8)} y={labelY} textAnchor={flip ? "end" : "start"}>
              {focused.label}
            </text>
            <text className="dash-value" x={readoutX + (flip ? -8 : 8)} y={valueY} textAnchor={flip ? "end" : "start"}>
              {fmt(focused.value)}
            </text>
          </g>
        )}
      </svg>
      <span className="dash-visually-hidden" aria-live="polite">{readoutText}</span>
    </>
  );
}
