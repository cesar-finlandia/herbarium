// The bar chart: compare periods or categories, vertical or horizontal.
// Binds product-ui.spec.md section 12.2.
"use client";
import * as React from "react";
import type { SeriesPoint } from "./types";
import { formatNumber } from "./format";
import { useChartBox } from "./measure";

export interface BarChartProps {
  items: SeriesPoint[];
  label: string;
  orientation?: "vertical" | "horizontal";
  highlight?: "last" | "max" | "none";
  format?: (n: number) => string;
}

export function BarChart(props: BarChartProps): JSX.Element {
  const { items, label, orientation = "vertical", highlight = "last", format } = props;
  const fmt = format ?? formatNumber;
  const [ref, box] = useChartBox("bars");
  const shown = items.slice(0, 12);
  const n = shown.length;
  const values = shown.map((item) => item.value);
  const max = n === 0 ? 0 : Math.max(...values);
  const highlightedIndex = highlight === "none" || n === 0
    ? -1
    : highlight === "max"
      ? values.indexOf(max)
      : n - 1;

  // The chart draws at its own pixel size: 1 unit of the viewBox is 1 px.
  const w = box.w;
  const h = box.h;

  if (orientation === "horizontal") {
    const rowHeight = n === 0 ? h : h / n;
    const barHeight = Math.max(6, Math.min(14, rowHeight * 0.5));
    const labelWidth = Math.min(150, Math.max(56, Math.round(w * 0.34)));
    const barStart = labelWidth;
    const barMax = Math.max(8, w - barStart - 44);
    return (
      <svg ref={ref} data-chart="bars" data-orientation={orientation} role="img" aria-label={label} viewBox={`0 0 ${w} ${h}`}>
        {shown.map((item, index) => {
          const y = rowHeight * index + rowHeight / 2;
          const isHi = index === highlightedIndex;
          const barWidth = max === 0 ? 0 : (item.value / max) * barMax;
          return (
            <g key={`${item.label}-${item.value}-${index}`}>
              <text className="dash-tick" x={0} y={y + 4} textAnchor="start">{item.label}</text>
              <rect
                className={isHi ? "dash-bar dash-bar-hi" : "dash-bar dash-bar-lo"}
                style={{ "--i": Math.min(index, 7) } as React.CSSProperties}
                x={barStart}
                y={y - barHeight / 2}
                width={barWidth}
                height={barHeight}
                rx={4}
              />
              <text className="dash-value" x={w} y={y + 4} textAnchor="end">{fmt(item.value)}</text>
            </g>
          );
        })}
      </svg>
    );
  }

  const baseline = Math.max(12, h - 20);
  const top = Math.min(20, Math.round(h * 0.16));
  const plotX = 6;
  const plotW = Math.max(8, w - plotX * 2);
  const slot = n === 0 ? plotW : plotW / n;
  const barWidth = Math.max(6, Math.min(48, slot * 0.6));
  return (
    <svg ref={ref} data-chart="bars" data-orientation={orientation} role="img" aria-label={label} viewBox={`0 0 ${w} ${h}`}>
      {shown.map((item, index) => {
        const isHi = index === highlightedIndex;
        const barHeight = max === 0 ? 0 : (item.value / max) * (baseline - top);
        const x = plotX + slot * index + (slot - barWidth) / 2;
        return (
          <g key={`${item.label}-${item.value}-${index}`}>
            <rect
              className={isHi ? "dash-bar dash-bar-hi" : "dash-bar dash-bar-lo"}
              style={{ "--i": Math.min(index, 7) } as React.CSSProperties}
              x={x}
              y={baseline - barHeight}
              width={barWidth}
              height={barHeight}
              rx={4}
            />
            <text className="dash-tick" x={x + barWidth / 2} y={baseline + 16} textAnchor="middle">{item.label}</text>
            <text className="dash-value" x={x + barWidth / 2} y={Math.max(11, baseline - barHeight - 6)} textAnchor="middle">
              {fmt(item.value)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
