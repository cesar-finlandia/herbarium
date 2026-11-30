// The explainer dialog: the second layer of embedded help.
// Binds product-ui.spec.md section 9 (embedded help).
import * as React from "react";

export interface ExplainerContent {
  what: string;
  who: string;
  steps: string[];
  reading: string;
}

export interface ExplainerLabels {
  open: string;
  close: string;
  startFirst: string;
  takeTour: string;
}

export interface ExplainerProps {
  content: ExplainerContent;
  labels: ExplainerLabels;
  onStartFirst?: () => void;
  onTakeTour?: () => void;
}

export function Explainer(props: ExplainerProps): JSX.Element {
  const { content, labels, onStartFirst, onTakeTour } = props;
  const [open, setOpen] = React.useState(false);
  const dialogRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    dialogRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const items = Array.from(dialogRef.current.querySelectorAll("button, a[href]")).filter(
        (el) => !(el as HTMLElement).hasAttribute("disabled"),
      ) as HTMLElement[];
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open ]);
  if (!open) {
    return (
      <button
        type="button"
        data-app-explainer
        style={{
          color: "var(--k-text)",
          background: "var(--k-bg-elevated)",
          border: "1px solid var(--k-border)",
          borderRadius: "var(--k-radius-control)",
          padding: "6px 12px",
        }}
        onClick={() => setOpen(true)}
      >
        {labels.open}
      </button>
    );
  }
  return (
    <>
      <button
        type="button"
        data-app-explainer
        style={{
          color: "var(--k-text)",
          background: "var(--k-bg-elevated)",
          border: "1px solid var(--k-border)",
          borderRadius: "var(--k-radius-control)",
          padding: "6px 12px",
        }}
        onClick={() => setOpen(true)}
      >
        {labels.open}
      </button>
      <div
        role="presentation"
        onClick={(event) => {
          if (event.target === event.currentTarget) setOpen(false);
        }}
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 70,
          background: "rgba(0, 0, 0, 0.4)",
          overflow: "auto",
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "center",
          padding: 24,
        }}
      >
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={content.what}
          tabIndex={-1}
          style={{
            maxWidth: 560,
            width: "100%",
            maxHeight: "calc(100vh - 48px)",
            overflow: "auto",
            background: "var(--k-bg-elevated)",
            color: "var(--k-text)",
            border: "1px solid var(--k-border)",
            borderRadius: "var(--k-radius-card)",
            boxShadow: "var(--k-shadow-3)",
            padding: 20,
          }}
        >
          <p>{content.what}</p>
          <p>{content.who}</p>
          <ol>
            {content.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <p>{content.reading}</p>
          {onStartFirst === undefined ? null : (
            <button
              type="button"
              onClick={() => {
                onStartFirst();
                setOpen(false);
              }}
            >
              {labels.startFirst}
            </button>
          )}
          {onTakeTour === undefined ? null : (
            <button
              type="button"
              onClick={() => {
                onTakeTour();
                setOpen(false);
              }}
            >
              {labels.takeTour}
            </button>
          )}
          <button type="button" onClick={() => setOpen(false)}>
            {labels.close}
          </button>
        </div>
      </div>
    </>
  );
}

