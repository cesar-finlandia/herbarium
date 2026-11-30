"use client";
import * as React from "react";

type TooltipProps = {
  content: string;
  children: React.ReactNode;
  side?: "top" | "bottom" | "left" | "right";
};

export function Tooltip(props: TooltipProps): JSX.Element {
  const { content, children, side = "top" } = props;
  const [visible, setVisible] = React.useState(false);
  const timeoutRef = React.useRef<number | null>(null);
  const triggerRef = React.useRef<HTMLDivElement>(null);
  const tooltipRef = React.useRef<HTMLDivElement>(null);
  const id = React.useId();

  const show = () => {
    if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
    timeoutRef.current = window.setTimeout(() => setVisible(true), 300);
  };
  const hide = () => {
    if (timeoutRef.current) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    setVisible(false);
  };

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide();
    };
    if (visible) document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [visible]);

  React.useEffect(() => {
    return () => {
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
    };
  }, []);

  const sideStyle: Record<string, React.CSSProperties> = {
    top: { bottom: "100%", left: "50%", transform: "translateX(-50%)", marginBottom: "6px" },
    bottom: { top: "100%", left: "50%", transform: "translateX(-50%)", marginTop: "6px" },
    left: { right: "100%", top: "50%", transform: "translateY(-50%)", marginRight: "6px" },
    right: { left: "100%", top: "50%", transform: "translateY(-50%)", marginLeft: "6px" },
  };

  const prefersReducedMotion =
    typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  const truncated = content.length > 5000 ? content.slice(0, 5000) + "..." : content;
  const title = content.length > 5000 ? content : undefined;

  return (
    <div
      ref={triggerRef}
      data-testid="tooltip-trigger"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      tabIndex={0}
      aria-describedby={visible ? id : undefined}
      style={{ display: "inline-flex", position: "relative", overflowWrap: "anywhere" }}
    >
      {children}
      {visible ? (
        <div
          ref={tooltipRef}
          id={id}
          role="tooltip"
          data-testid="tooltip-content"
          data-side={side}
          title={title}
          style={{
            position: "absolute",
            background: "var(--color-fg)",
            color: "var(--color-bg)",
            padding: "6px 8px",
            borderRadius: "6px",
            fontSize: "12px",
            whiteSpace: "nowrap",
            maxWidth: "320px",
            overflow: "hidden",
            textOverflow: "ellipsis",
            zIndex: 40,
            pointerEvents: "none",
            animation: prefersReducedMotion ? "none" : "fadeIn 100ms ease-out",
            overflowWrap: "anywhere",
            ...sideStyle[side],
          }}
        >
          {truncated}
        </div>
      ) : null}
      <style>{`@keyframes fadeIn{from{opacity:0}to{opacity:1}} @media(prefers-reduced-motion:reduce){[data-testid="tooltip-content"]{animation:none !important;}}`}</style>
    </div>
  );
}
