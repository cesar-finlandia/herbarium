// The first-run tour: the third layer of embedded help.
// Binds product-ui.spec.md section 9 (embedded help).
import * as React from "react";

export interface TourStep {
  id: string;
  title: string;
  text: string;
}

export interface TourLabels {
  next: string;
  done: string;
  skip: string;
  counter: string;
}

export interface TourPersistence {
  read(): Promise<boolean>;
  write(): Promise<void>;
}

export interface FirstRunTourProps {
  storageKey: string;
  steps: TourStep[];
  labels: TourLabels;
  open?: boolean;
  onClose?: () => void;
  persistence?: TourPersistence;
}

function findAnchor(id: string): HTMLElement | null {
  try {
    return document.querySelector(`[data-tutorial-step="${id}"]`) as HTMLElement | null;
  } catch {
    return null;
  }
}

export function FirstRunTour(props: FirstRunTourProps): JSX.Element | null {
  const { storageKey, steps, labels, open, onClose, persistence } = props;
  const [closed, setClosed] = React.useState(false);
  const [at, setAt] = React.useState(0);
  // Unknown until the effect reads storage: rendering nothing meanwhile avoids
  // flashing the first step on every page load for people who finished the tour.
  const [storedDone, setStoredDone] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    if (persistence !== undefined) {
      persistence.read().then(
        (done) => setStoredDone(done === true),
        () => setStoredDone(false),
      );
      return;
    }
    try {
      setStoredDone(localStorage.getItem(storageKey) === "done");
    } catch {
      setStoredDone(false);
    }
  }, [storageKey, persistence]);
  const finish = React.useCallback(
    (callClose: boolean) => {
      if (persistence !== undefined) {
        persistence.write().catch(() => undefined);
      } else {
        try {
          localStorage.setItem(storageKey, "done");
        } catch {
          /* blocked storage: the tour simply opens again next visit */
        }
      }
      setClosed(true);
      if (callClose) onClose?.();
    },
    [storageKey, onClose, persistence],
  );
  // A step whose anchor is missing is skipped without an error.
  React.useEffect(() => {
    let next = at;
    while (next < steps.length && findAnchor(steps[next]?.id ?? "") === null) next += 1;
    if (next !== at) setAt(next);
  });
  // Anchors can mount after the first paint (a lazily loaded page commits later
  // than the shell that hosts the tour). The skip above would then discard every
  // step for good, so the tour never opens. Watch for late anchors and recover:
  // when nothing is shown because every step was skipped, jump back to the
  // first step whose anchor exists. Finished and closed states still render
  // nothing (see `visible`), so this only revives a tour that skipped too early.
  React.useEffect(() => {
    if (typeof MutationObserver === "undefined" || typeof document === "undefined") return;
    const observer = new MutationObserver(() => {
      setAt((current) => {
        if (current < steps.length) return current;
        let first = 0;
        while (first < steps.length && findAnchor(steps[first]?.id ?? "") === null) first += 1;
        return first < steps.length ? first : current;
      });
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-tutorial-step"],
    });
    return () => observer.disconnect();
  }, [steps]);
  const visible = open === undefined ? storedDone === false && !closed : open && !closed;
  React.useEffect(() => {
    if (!visible) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") finish(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [visible, finish]);
  React.useEffect(() => {
    if (!visible || at >= steps.length) return;
    const anchor = findAnchor(steps[at]?.id ?? "");
    if (!anchor) return;
    const previous = anchor.style.outline;
    anchor.style.outline = "2px solid var(--k-accent)";
    try {
      anchor.scrollIntoView?.({ block: "nearest" });
    } catch {
      /* jsdom and older browsers: highlighting still applies */
    }
    return () => {
      anchor.style.outline = previous;
    };
  }, [visible, at, steps]);
  if (!visible || at >= steps.length) return null;
  const step = steps[at];
  if (step === undefined) return null;
  if (findAnchor(step.id) === null && typeof document !== "undefined") {
    // Anchors resolve after commit; the effect above advances past the missing one.
  }
  const last = at === steps.length - 1;
  const counter = labels.counter.replace("{n}", String(at + 1)).replace("{total}", String(steps.length));
  return (
    <div
      data-tutorial
      style={{ position: "fixed", inset: 0, zIndex: 80, pointerEvents: "none" }}
    >
      <div
        role="dialog"
        aria-label={step.title}
        style={{
          position: "fixed",
          zIndex: 80,
          pointerEvents: "auto",
          maxWidth: 320,
          padding: 16,
          borderRadius: "var(--k-radius-card)",
          border: "1px solid var(--k-border)",
          background: "var(--k-bg-elevated)",
          color: "var(--k-text)",
          boxShadow: "var(--k-shadow-3)",
          animation: "k-tour-in var(--k-motion) ease",
        }}
      >
        <strong>{step.title}</strong>
        <p>{step.text}</p>
        <p>{counter}</p>
        <button
          type="button"
          onClick={() => {
            if (last) finish(true);
            else setAt(at + 1);
          }}
        >
          {last ? labels.done : labels.next}
        </button>
        <button
          type="button"
          onClick={() => finish(true)}
        >
          {labels.skip}
        </button>
      </div>
    </div>
  );
}
