// The non-wrapping metric: label, tabular value, and support line.
// Binds product-ui.spec.md section 5 (metric).
import * as React from "react";

export interface MetricProps {
  label: string;
  value: string;
  support?: string;
  hero?: boolean;
}

export function Metric(props: MetricProps): JSX.Element {
  const { label, value, support, hero = false } = props;
  return (
    <div data-metric={true} data-hero={hero ? "true" : undefined}>
      <div className="k-label">{label}</div>
      <div className={hero ? "k-metric-value k-metric-hero" : "k-metric-value"}>{value}</div>
      {support === undefined ? null : <div className="k-support">{support}</div>}
    </div>
  );
}
