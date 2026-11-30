"use client";
import * as React from "react";

type SelectProps = {
  value: string;
  onValueChange: (v: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
  disabled?: boolean;
  label?: string;
  /** The accessible name when there is no visible `label` (WCAG 4.1.2). */
  ariaLabel?: string;
  id: string;
};

const focusCss = `.fp-select:focus-visible{outline:2px solid var(--color-accent);outline-offset:2px}`;
function ensureStyle() {
  if (typeof document === "undefined") return;
  if (document.getElementById("fp-select-style")) return;
  const s = document.createElement("style");
  s.id = "fp-select-style";
  s.textContent = focusCss;
  document.head.appendChild(s);
}

export function Select(props: SelectProps): JSX.Element {
  if (typeof document !== "undefined") ensureStyle();
  const [open, setOpen] = React.useState(false);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const listRef = React.useRef<HTMLUListElement>(null);
  const selected = props.options.find((o) => o.value === props.value);
  const focusedIndexRef = React.useRef<number>(props.options.findIndex((o) => o.value === props.value));

  const close = React.useCallback(() => setOpen(false), []);

  React.useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
        triggerRef.current?.focus();
      }
    };
    const clickOutside = (e: MouseEvent) => {
      if (triggerRef.current && !triggerRef.current.contains(e.target as Node) && listRef.current && !listRef.current.contains(e.target as Node)) {
        close();
      }
    };
    document.addEventListener("keydown", handler);
    document.addEventListener("mousedown", clickOutside);
    return () => {
      document.removeEventListener("keydown", handler);
      document.removeEventListener("mousedown", clickOutside);
    };
  }, [open, close]);

  const handleTriggerKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) setOpen(true);
      else {
        const delta = e.key === "ArrowDown" ? 1 : -1;
        let next = focusedIndexRef.current + delta;
        if (next < 0) next = props.options.length - 1;
        if (next >= props.options.length) next = 0;
        focusedIndexRef.current = next;
        const el = listRef.current?.children[next] as HTMLElement | undefined;
        el?.focus();
      }
    }
    if (e.key === "Enter" || e.key === " ") {
      if (!open) {
        e.preventDefault();
        setOpen(true);
      }
    }
    if (e.key === "Escape" && open) {
      e.preventDefault();
      close();
    }
  };

  const handleOptionKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = (idx + 1) % props.options.length;
      focusedIndexRef.current = next;
      (listRef.current?.children[next] as HTMLElement)?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const next = (idx - 1 + props.options.length) % props.options.length;
      focusedIndexRef.current = next;
      (listRef.current?.children[next] as HTMLElement)?.focus();
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const opt = props.options[idx];
      if (opt) {
        props.onValueChange(opt.value);
        close();
        triggerRef.current?.focus();
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
      triggerRef.current?.focus();
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "4px", overflowWrap: "anywhere", maxWidth: "100%" }}>
      {props.label ? (
        <label htmlFor={props.id} style={{ fontSize: "14px", fontWeight: 500, overflowWrap: "anywhere", maxWidth: "100%", wordBreak: "break-word" }}>
          {props.label}
        </label>
      ) : null}
      <button
        ref={triggerRef}
        id={props.id}
        type="button"
        role="combobox"
        aria-label={props.label ? undefined : props.ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${props.id}-listbox`}
        disabled={props.disabled}
        onClick={() => !props.disabled && setOpen((v) => !v)}
        onKeyDown={handleTriggerKeyDown}
        className="fp-select"
        style={{
          padding: "8px 12px",
          borderRadius: "8px",
          border: "1px solid var(--color-border)",
          background: "var(--color-bg)",
          color: "var(--color-fg)",
          fontSize: "14px",
          width: "100%",
          textAlign: "left",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          cursor: props.disabled ? "not-allowed" : "pointer",
          overflowWrap: "anywhere",
          maxWidth: "100%",
        }}
      >
        <span style={{ overflowWrap: "anywhere", wordBreak: "break-word" }}>{selected?.label ?? props.placeholder ?? "Select..."}</span>
        <span aria-hidden="true" style={{ marginLeft: "8px" }}>▾</span>
      </button>
      {open ? (
        <ul
          ref={listRef}
          id={`${props.id}-listbox`}
          role="listbox"
          aria-labelledby={props.label ? props.id : undefined}
          style={{
            listStyle: "none",
            margin: 0,
            padding: "4px 0",
            border: "1px solid var(--color-border)",
            borderRadius: "8px",
            background: "var(--color-bg)",
            maxHeight: "200px",
            overflowY: "auto",
            overflowWrap: "anywhere",
            maxWidth: "100%",
          }}
        >
          {props.options.map((opt, idx) => (
            <li
              key={opt.value}
              role="option"
              aria-selected={opt.value === props.value}
              tabIndex={0}
              onClick={() => {
                props.onValueChange(opt.value);
                close();
                triggerRef.current?.focus();
              }}
              onKeyDown={(e) => handleOptionKeyDown(e, idx)}
              style={{
                padding: "8px 12px",
                cursor: "pointer",
                background: opt.value === props.value ? "var(--color-muted)" : "transparent",
                overflowWrap: "anywhere",
                wordBreak: "break-word",
              }}
            >
              {opt.label}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
