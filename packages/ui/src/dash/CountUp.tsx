// The counted metric of the dashboard kit. Binds product-ui.spec.md sections 12.2 and 12.5.
"use client";
import * as React from "react";
import { formatNumber } from "./format";
import { useCountUp } from "./motion";

export interface CountUpProps {
  value: number;
  format?: (n: number) => string;
  durationMs?: number;
  size?: "s" | "m" | "l";
  heroMetric?: boolean;
  unit?: string;
  className?: string;
}

export function CountUp(props: CountUpProps): JSX.Element {
  const { value, format, durationMs, size, heroMetric, unit, className } = props;
  const counted = useCountUp(value, durationMs === undefined ? undefined : { durationMs });
  const text = (format ?? formatNumber)(counted);
  return (
    <span className="dash-metric-wrap">
      <span
        className={className === undefined ? "dash-metric" : "dash-metric " + className}
        data-metric
        data-countup
        data-value={String(value)}
        data-size={size ?? "s"}
        {...(heroMetric === true ? { "data-hero-metric": "" } : {})}
      >
        {text}
      </span>
      {unit === undefined ? null : <span className="dash-unit">{unit}</span>}
    </span>
  );
}
