"use client";
import * as React from "react";

type MenuItem = {
  label: string;
  onSelect: () => void;
  disabled?: boolean;
  destructive?: boolean;
};

type MenuProps = {
  trigger: React.ReactNode;
  items: MenuItem[];
};

export function Menu(props: MenuProps): JSX.Element {
  const { trigger, items } = props;
  const [open, setOpen] = React.useState(false);
  const [focusedIndex, setFocusedIndex] = React.useState<number>(-1);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);
  const itemRefs = React.useRef<Map<number, HTMLDivElement>>(new Map());

  const safeItems = Array.isArray(items) ? items : [];

  const close = React.useCallback(() => {
    setOpen(false);
    setFocusedIndex(-1);
    triggerRef.current?.focus();
  }, []);

  const openMenu = () => {
    setOpen(true);
    setFocusedIndex(safeItems.findIndex((it) => !it.disabled));
  };

  React.useEffect(() => {
    if (open) {
      const firstEnabled = safeItems.findIndex((it) => !it.disabled);
      setFocusedIndex(firstEnabled >= 0 ? firstEnabled : -1);
      // focus menu
      requestAnimationFrame(() => {
        if (firstEnabled >= 0) {
          itemRefs.current.get(firstEnabled)?.focus();
        } else {
          menuRef.current?.focus();
        }
      });
    }
  }, [open, safeItems]);

  const handleTriggerKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) openMenu();
    }
  };

  const handleMenuKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      let next = focusedIndex;
      for (let i = 0; i < safeItems.length; i++) {
        next = (next + 1) % safeItems.length;
        if (!safeItems[next]?.disabled) break;
      }
      setFocusedIndex(next);
      itemRefs.current.get(next)?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      let prev = focusedIndex;
      for (let i = 0; i < safeItems.length; i++) {
        prev = (prev - 1 + safeItems.length) % safeItems.length;
        if (!safeItems[prev]?.disabled) break;
      }
      setFocusedIndex(prev);
      itemRefs.current.get(prev)?.focus();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (focusedIndex >= 0) {
        const item = safeItems[focusedIndex];
        if (item && !item.disabled) {
          item.onSelect();
          close();
        }
      }
    } else if (e.key === "Home") {
      e.preventDefault();
      const first = safeItems.findIndex((it) => !it.disabled);
      if (first >= 0) {
        setFocusedIndex(first);
        itemRefs.current.get(first)?.focus();
      }
    } else if (e.key === "End") {
      e.preventDefault();
      let last = -1;
      for (let i = safeItems.length - 1; i >= 0; i--) if (!safeItems[i]?.disabled) { last = i; break; }
      if (last >= 0) {
        setFocusedIndex(last);
        itemRefs.current.get(last)?.focus();
      }
    }
  };

  React.useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(e.target as Node) &&
        triggerRef.current &&
        !triggerRef.current.contains(e.target as Node)
      ) {
        close();
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onEsc);
    };
  }, [open, close]);

  const prefersReducedMotion =
    typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  return (
    <div style={{ position: "relative", display: "inline-block" }} data-testid="menu-wrapper">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid="menu-trigger"
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={handleTriggerKeyDown}
        style={{
          display: "inline-flex",
          alignItems: "center",
          cursor: "pointer",
          background: "transparent",
          border: "none",
          padding: 0,
        }}
      >
        {trigger}
      </button>
      {open ? (
        <div
          ref={menuRef}
          role="menu"
          data-testid="menu-content"
          tabIndex={-1}
          onKeyDown={handleMenuKeyDown}
          style={{
            position: "absolute",
            top: "100%",
            left: 0,
            marginTop: "4px",
            minWidth: "160px",
            background: "var(--color-bg)",
            border: "1px solid var(--color-border)",
            borderRadius: "8px",
            boxShadow: "0 4px 6px rgba(0,0,0,0.1)",
            padding: "4px",
            zIndex: 30,
            outline: "none",
            animation: prefersReducedMotion ? "none" : "fadeIn 100ms ease-out",
            overflowWrap: "anywhere",
            maxWidth: "320px",
          }}
        >
          {safeItems.map((item, idx) => {
            const isFocused = idx === focusedIndex;
            const isDisabled = !!item.disabled;
            return (
              <div
                key={`${item.label}-${idx}`}
                role="menuitem"
                aria-disabled={isDisabled ? true : undefined}
                tabIndex={isDisabled ? -1 : 0}
                data-testid={`menu-item-${idx}`}
                data-destructive={item.destructive ? true : undefined}
                ref={(el) => {
                  if (el) itemRefs.current.set(idx, el);
                  else itemRefs.current.delete(idx);
                }}
                onClick={() => {
                  if (isDisabled) return;
                  item.onSelect();
                  close();
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !isDisabled) {
                    e.preventDefault();
                    item.onSelect();
                    close();
                  }
                }}
                style={{
                  padding: "8px 12px",
                  borderRadius: "6px",
                  cursor: isDisabled ? "not-allowed" : "pointer",
                  opacity: isDisabled ? 0.5 : 1,
                  background: isFocused ? "var(--color-muted)" : "transparent",
                  color: item.destructive ? "var(--color-danger)" : "var(--color-fg)",
                  fontSize: "14px",
                  outline: isFocused ? "2px solid var(--color-accent)" : "none",
                  outlineOffset: isFocused ? " -1px" : undefined,
                  overflowWrap: "anywhere",
                  wordBreak: "break-word",
                }}
              >
                {item.label}
              </div>
            );
          })}
        </div>
      ) : null}
      <style>{`@keyframes fadeIn{from{opacity:0}to{opacity:1}} @media(prefers-reduced-motion:reduce){[data-testid="menu-content"]{animation:none !important;}}`}</style>
    </div>
  );
}
