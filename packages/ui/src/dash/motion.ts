// The motion hooks of the dashboard kit: reduced-motion detection and count-up.
// Binds product-ui.spec.md section 12.5. No animation library.
import * as React from "react";

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";

/** False on the server and before mount; true when the media query matches. */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = React.useState(false);
  React.useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(REDUCED_QUERY);
    setReduced(query.matches);
    const onChange = (event: MediaQueryListEvent | MediaQueryList) => setReduced(event.matches);
    if (typeof query.addEventListener === "function") {
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    }
    query.addListener(onChange);
    return () => query.removeListener(onChange);
  }, []);
  return reduced;
}

function nowMs(): number {
  return Date.now();
}

export interface CountUpOptions {
  durationMs?: number;
  enabled?: boolean;
}

/**
 * Counts to `target` with requestAnimationFrame over durationMs (400) using the
 * ease-out curve 1 - (1 - t)^3 and ends exactly on `target`. Returns `target` at
 * once when reduced motion is on, `enabled` is false, or requestAnimationFrame
 * is missing. First paint (SSR and hydration) is always `target`: the
 * server/client branch this hook replaced rendered 0 on the client and threw
 * a hydration mismatch on every nonzero dashboard (E2E C-008). The count runs
 * as a post-mount effect from 0, so the animation still plays.
 */
export function useCountUp(target: number, opts: CountUpOptions = {}): number {
  const reduced = usePrefersReducedMotion();
  const enabled = opts.enabled !== false;
  const durationMs = opts.durationMs ?? 400;
  const canAnimate = enabled
    && !reduced
    && typeof window !== "undefined"
    && typeof window.requestAnimationFrame === "function";

  const [value, setValue] = React.useState<number>(target);
  const onScreen = React.useRef<number>(0);
  const frame = React.useRef<number | null>(null);

  React.useEffect(() => {
    if (!canAnimate) {
      onScreen.current = target;
      setValue(target);
      return;
    }
    const from = onScreen.current;
    const start = nowMs();
    const step = () => {
      const elapsed = nowMs() - start;
      const t = durationMs <= 0 ? 1 : Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      if (t < 1) {
        const next = from + (target - from) * eased;
        onScreen.current = next;
        setValue(next);
        frame.current = window.requestAnimationFrame(step);
      } else {
        onScreen.current = target;
        setValue(target);
      }
    };
    frame.current = window.requestAnimationFrame(step);
    return () => {
      if (frame.current !== null) window.cancelAnimationFrame(frame.current);
      frame.current = null;
    };
  }, [target, canAnimate, durationMs]);

  return value;
}
