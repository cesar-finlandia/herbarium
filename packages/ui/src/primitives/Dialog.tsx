"use client";
import * as React from "react";

type DialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
};

export function Dialog(props: DialogProps): JSX.Element | null {
  const { open, onOpenChange, title, description, children } = props;
  const overlayRef = React.useRef<HTMLDivElement>(null);
  const contentRef = React.useRef<HTMLDivElement>(null);
  const previousActive = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    if (open) {
      previousActive.current = document.activeElement as HTMLElement | null;
      // focus trap: focus content
      requestAnimationFrame(() => {
        contentRef.current?.focus();
      });
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onOpenChange(false);
        }
        // focus trap: keep focus inside
        if (e.key === "Tab" && contentRef.current) {
          const focusable = contentRef.current.querySelectorAll<HTMLElement>(
            'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
          );
          if (focusable.length === 0) return;
          const first = focusable[0]!;
          const last = focusable[focusable.length - 1]!;
          if (e.shiftKey) {
            if (document.activeElement === first) {
              e.preventDefault();
              last.focus();
            }
          } else {
            if (document.activeElement === last) {
              e.preventDefault();
              first.focus();
            }
          }
        }
      };
      document.addEventListener("keydown", onKeyDown);
      return () => {
        document.removeEventListener("keydown", onKeyDown);
        // restore focus
        previousActive.current?.focus();
      };
    }
  }, [open, onOpenChange]);

  if (!open) return null;

  const handleOverlayClick = (e: React.MouseEvent) => {
    if (e.target === overlayRef.current) {
      onOpenChange(false);
    }
  };

  // prefers-reduced-motion check
  const prefersReducedMotion =
    typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  return (
    <div
      ref={overlayRef}
      onClick={handleOverlayClick}
      data-testid="dialog-overlay"
      style={{
        position: "fixed",
        inset: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(0,0,0,0.4)",
        zIndex: 50,
        animation: prefersReducedMotion ? "none" : "fadeIn 150ms ease-out",
      }}
    >
      <div
        ref={contentRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        aria-labelledby="dialog-title"
        aria-describedby={description ? "dialog-desc" : undefined}
        tabIndex={-1}
        data-testid="dialog-content"
        style={{
          background: "var(--color-bg, #ffffff)",
          color: "var(--color-fg, #1c1a17)",
          borderRadius: "12px",
          padding: "24px",
          minWidth: "320px",
          maxWidth: "90vw",
          maxHeight: "90vh",
          overflow: "auto",
          boxShadow: "0 10px 15px rgba(0,0,0,0.1)",
          outline: "none",
        position: "relative",
          animation: prefersReducedMotion ? "none" : "fadeIn 150ms ease-out",
          overflowWrap: "anywhere",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="dialog-title" style={{ margin: "0 0 8px 0", fontSize: "18px", fontWeight: 600 }}>
          {title}
        </h2>
        {description ? (
          <p id="dialog-desc" style={{ margin: "0 0 16px 0", fontSize: "14px", color: "var(--color-muted, #57534e)" }}>
            {description}
          </p>
        ) : null}
        <div>{children}</div>
        <button
          type="button"
          aria-label="Close dialog"
          onClick={() => onOpenChange(false)}
          style={{
            position: "absolute",
            top: "12px",
            right: "12px",
            background: "transparent",
            border: "none",
            cursor: "pointer",
            fontSize: "18px",
          }}
        >
          ×
        </button>
      </div>
      <style>{`@keyframes fadeIn{from{opacity:0}to{opacity:1}} .dialog-overlay:focus-visible{outline:2px solid var(--color-accent, #0A7C6E);outline-offset:2px}`}</style>
    </div>
  );
}
