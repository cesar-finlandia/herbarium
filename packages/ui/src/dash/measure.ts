// The measured box of a chart: its real pixel size, so a chart's viewBox is 1 unit = 1 px.
// Binds product-ui.spec.md section 12.2 (the marks are drawn at their true size).
"use client";
import * as React from "react";

export interface ChartBox {
  w: number;
  h: number;
}

/** The size a chart falls back to when nothing measured it (a test renderer, print, SSR). */
export function chartFallback(kind: "spark" | "area" | "bars"): ChartBox {
  if (kind === "spark") return { w: 160, h: 40 };
  if (kind === "area") return { w: 560, h: 220 };
  return { w: 320, h: 160 };
}

/**
 * The measured size of a chart's element: a ResizeObserver when the environment has one,
 * the fallback size when it does not. The element keeps its CSS size (the widget sizes it),
 * and the chart draws into `viewBox="0 0 w h"`, so a stroke of 2 is two pixels.
 */
export function useChartBox(kind: "spark" | "area" | "bars"): [React.RefObject<SVGSVGElement | null>, ChartBox] {
  const fallback = React.useMemo(() => chartFallback(kind), [kind]);
  const ref = React.useRef<SVGSVGElement | null>(null);
  const [box, setBox] = React.useState<ChartBox>(fallback);

  React.useEffect(() => {
    const element = ref.current;
    if (element === null) return;
    const apply = (width: number, height: number): void => {
      const w = Math.round(width);
      const h = Math.round(height);
      if (w < 1 || h < 1) return;
      setBox((previous) => (previous.w === w && previous.h === h ? previous : { w, h }));
    };
    const rect = element.getBoundingClientRect();
    apply(rect.width, rect.height);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const content = entry.contentRect;
        apply(content.width, content.height);
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return [ref, box];
}
