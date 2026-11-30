// The live-source dot: pulse while live, a still dot with a ring under reduced
// motion. Binds product-ui.spec.md section 12.2 and 12.5.
import * as React from "react";
import type { LiveState } from "./types";

export interface LiveDotProps {
  state: LiveState;
  label: string;
}

export function LiveDot(props: LiveDotProps): JSX.Element {
  const { state, label } = props;
  return <span className="dash-live" data-live={state} role="img" aria-label={label} />;
}
