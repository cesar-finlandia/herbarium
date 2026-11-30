// The delta chip: one number's direction, with words for screen readers.
// Binds product-ui.spec.md section 12.2 and rule 5.2.3.
"use client";
import * as React from "react";
import { Icon } from "./Icon";

export interface DeltaProps {
  value: number;
  label?: string;
}

export function Delta(props: DeltaProps): JSX.Element {
  const { value, label } = props;
  const first = React.useRef(true);
  const [flash, setFlash] = React.useState(false);

  React.useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setFlash(true);
    const timer = setTimeout(() => setFlash(false), 300);
    return () => clearTimeout(timer);
  }, [value]);

  const tone = value > 0.5 ? "up" : value < -0.5 ? "down" : "flat";
  const rounded = Math.round(Math.abs(value));
  const sign = tone === "up" ? "+" : tone === "down" ? "-" : "";
  const word = tone === "up" ? "up" : tone === "down" ? "down" : "unchanged";
  const iconName = tone === "up" ? "trendUp" : tone === "down" ? "trendDown" : "minus";
  const spoken = `${word} ${rounded} percent${label === undefined ? "" : " " + label}`;
  return (
    <span className="dash-delta" data-tone={tone} data-flash={flash ? "" : undefined}>
      <Icon name={iconName} size={16} />
      <span aria-hidden="true">{`${sign}${rounded}%`}</span>
      <span className="dash-visually-hidden">{spoken}</span>
    </span>
  );
}
