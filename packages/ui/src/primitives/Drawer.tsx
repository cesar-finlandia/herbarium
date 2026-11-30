"use client";
import * as React from "react";

type DrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  side?: "left" | "right" | "bottom";
  children: React.ReactNode;
};

export function Drawer(props: DrawerProps): JSX.Element | null {
  const { open, onOpenChange, title, side = "right", children } = props;
  const contentRef = React.useRef<HTMLDivElement>(null);
  const overlayRef = React.useRef<HTMLDivElement>(null);
  const prevActive = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    if (open) {
      prevActive.current = document.activeElement as HTMLElement | null;
      requestAnimationFrame(() => contentRef.current?.focus());
      const onKey = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onOpenChange(false);
        }
      };
      document.addEventListener("keydown", onKey);
      return () => {
        document.removeEventListener("keydown", onKey);
        prevActive.current?.focus();
      };
    }
  }, [open, onOpenChange]);

  if (!open) return null;

  const handleOverlayClick = (e: React.MouseEvent) => {
    if (e.target === overlayRef.current) onOpenChange(false);
  };

  const prefersReducedMotion =
    typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  const sideStyles: Record<string, React.CSSProperties> = {
    left: { left: 0, top: 0, bottom: 0, width: "320px", maxWidth: "80vw", borderRight: "1px solid var(--color-border)" },
    right: { right: 0, top: 0, bottom: 0, width: "320px", maxWidth: "80vw", borderLeft: "1px solid var(--color-border)" },
    bottom: { left: 0, right: 0, bottom: 0, height: "40vh", maxHeight: "80vh", borderTop: "1px solid var(--color-border)" },
  };

  const animationName = side === "left" ? "slideInLeft" : side === "right" ? "slideInRight" : "slideInBottom";
  const animation = prefersReducedMotion ? "none" : `${animationName} 250ms cubic-bezier(0,0,0.2,1)`;

  return (
    <div
      ref={overlayRef}
      onClick={handleOverlayClick}
      data-testid="drawer-overlay"
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.3)",
        zIndex: 50,
        display: "flex",
      }}
    >
      <div
        ref={contentRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        data-testid="drawer-content"
        data-side={side}
        style={{
          position: "fixed",
          background: "var(--color-bg)",
          color: "var(--color-fg)",
          padding: "24px",
          overflow: "auto",
          outline: "none",
          animation,
          overflowWrap: "anywhere",
          maxWidth: "100%",
          ...sideStyles[side],
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 style={{ margin: "0 0 16px 0", fontSize: "18px", fontWeight: 600 }}>{title}</h2>
        <div>{children}</div>
        <button
          type="button"
          aria-label="Close drawer"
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
      <style>{`
        @keyframes slideInRight{from{transform:translateX(100%)}to{transform:translateX(0)}}
        @keyframes slideInLeft{from{transform:translateX(-100%)}to{transform:translateX(0)}}
        @keyframes slideInBottom{from{transform:translateY(100%)}to{transform:translateY(0)}}
        @media (prefers-reduced-motion: reduce){
          [data-testid="drawer-content"]{animation:none !important;}
        }
      `}</style>
    </div>
  );
}
