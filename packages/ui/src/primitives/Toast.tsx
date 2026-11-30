"use client";
import * as React from "react";
import { createPortal } from "react-dom";

type ToastVariant = "info" | "success" | "warning" | "error";

type ToastProps = {
  title: string;
  description?: string;
  variant?: ToastVariant;
  durationMs?: number;
};

type ToastInternal = ToastProps & { id: string };

const ToastContext = React.createContext<{
  toasts: ToastInternal[];
  addToast: (t: ToastProps) => void;
  removeToast: (id: string) => void;
} | null>(null);

let toastIdCounter = 0;

const variantToColor: Record<ToastVariant, React.CSSProperties> = {
  info: { background: "#dbeafe", color: "#1e40af", border: "1px solid #93c5fd" },
  success: { background: "#dcfce7", color: "#166534", border: "1px solid #86efac" },
  warning: { background: "#fef9c3", color: "#854d0e", border: "1px solid #fde047" },
  error: { background: "#fee2e2", color: "#991b1b", border: "1px solid #fca5a5" },
};

export function Toast(props: ToastProps): JSX.Element {
  const duration = props.durationMs ?? 4000;
  const variant = props.variant ?? "info";
  const [visible, setVisible] = React.useState(true);
  const prefersReducedMotion =
    typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  React.useEffect(() => {
    if (duration <= 0) return;
    const t = setTimeout(() => setVisible(false), duration);
    return () => clearTimeout(t);
  }, [duration]);

  if (!visible) return null as unknown as JSX.Element;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="toast"
      data-variant={variant}
      style={{
        padding: "12px 16px",
        borderRadius: "8px",
        display: "flex",
        flexDirection: "column",
        gap: "4px",
        minWidth: "280px",
        maxWidth: "400px",
        boxShadow: "0 4px 6px rgba(0,0,0,0.1)",
        animation: prefersReducedMotion ? "none" : "toastIn 150ms ease-out",
        overflowWrap: "anywhere",
        wordBreak: "break-word",
        ...variantToColor[variant],
      }}
    >
      <strong style={{ fontSize: "14px", overflowWrap: "anywhere" }}>{props.title}</strong>
      {props.description ? (
        <span style={{ fontSize: "13px", opacity: 0.9, overflowWrap: "anywhere" }}>{props.description}</span>
      ) : null}
      <style>{`@keyframes toastIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}} @media(prefers-reduced-motion:reduce){[data-testid="toast"]{animation:none !important;}}`}</style>
    </div>
  );
}

export function Toaster(): JSX.Element {
  const [toasts, setToasts] = React.useState<ToastInternal[]>([]);

  const addToast = React.useCallback((t: ToastProps) => {
    const id = `toast-${++toastIdCounter}-${Date.now()}`;
    setToasts((prev) => [...prev, { ...t, id }]);
    const dur = t.durationMs ?? 4000;
    if (dur > 0) {
      setTimeout(() => {
        setToasts((prev) => prev.filter((x) => x.id !== id));
      }, dur);
    }
  }, []);

  const removeToast = React.useCallback((id: string) => {
    setToasts((prev) => prev.filter((x) => x.id !== id));
  }, []);

  // expose via context and also window for tests?
  // We'll attach to global via custom event? Keep simple.

  const contextValue = React.useMemo(() => ({ toasts, addToast, removeToast }), [toasts, addToast, removeToast]);

  const portalContent = (
    <div
      data-testid="toaster"
      style={{
        position: "fixed",
        bottom: "16px",
        right: "16px",
        display: "flex",
        flexDirection: "column",
        gap: "8px",
        zIndex: 100,
        pointerEvents: "none",
      }}
    >
      {toasts.map((t) => {
        const toastProps: ToastProps = { title: t.title };
        if (t.description !== undefined) (toastProps as Record<string, unknown>).description = t.description;
        if (t.variant !== undefined) (toastProps as Record<string, unknown>).variant = t.variant;
        if (t.durationMs !== undefined) (toastProps as Record<string, unknown>).durationMs = t.durationMs;
        return (
          <div key={t.id} style={{ pointerEvents: "auto" }}>
            <Toast {...toastProps} />
          </div>
        );
      })}
    </div>
  );

  if (typeof document !== "undefined" && document.body) {
    return (
      <ToastContext.Provider value={contextValue}>
        {createPortal(portalContent, document.body)}
      </ToastContext.Provider>
    );
  }

  return <ToastContext.Provider value={contextValue}>{portalContent}</ToastContext.Provider>;
}

// Hook for programmatic usage (not required but useful)
export function useToast() {
  const ctx = React.useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within Toaster");
  return ctx;
}
