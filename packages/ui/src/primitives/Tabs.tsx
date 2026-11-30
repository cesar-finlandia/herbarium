"use client";
import * as React from "react";

type TabItem = { value: string; label: string; content: React.ReactNode };

type TabsProps = {
  value: string;
  onValueChange: (v: string) => void;
  tabs: TabItem[];
};

const hostileStyle: React.CSSProperties = {
  overflowWrap: "anywhere",
  maxWidth: "100%",
  wordBreak: "break-word",
};

export function Tabs(props: TabsProps): JSX.Element {
  const { value, onValueChange, tabs } = props;
  const tabRefs = React.useRef<Map<string, HTMLButtonElement>>(new Map());

  const activeIndex = tabs.findIndex((t) => t.value === value);
  const activeContent = tabs.find((t) => t.value === value)?.content ?? null;

  const focusTab = (idx: number) => {
    const normalized = ((idx % tabs.length) + tabs.length) % tabs.length;
    const entry = tabs[normalized];
    if (!entry) return;
    const el = tabRefs.current.get(entry.value);
    el?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const delta = e.key === "ArrowRight" ? 1 : -1;
      const nextIdx = ((activeIndex === -1 ? 0 : activeIndex) + delta + tabs.length) % tabs.length;
      const nextEntry = tabs[nextIdx];
      if (!nextEntry) return;
      const nextValue = nextEntry.value;
      onValueChange(nextValue);
      // focus after state update
      requestAnimationFrame(() => {
        const el = tabRefs.current.get(nextValue);
        el?.focus();
      });
    }
  };

  React.useEffect(() => {
    // ensure focus ring style injected
    if (typeof document !== "undefined" && !document.getElementById("fp-tabs-style")) {
      const s = document.createElement("style");
      s.id = "fp-tabs-style";
      s.textContent = `.fp-tab:focus-visible{outline:2px solid var(--color-accent);outline-offset:2px}`;
      document.head.appendChild(s);
    }
  }, []);

  return (
    <div style={hostileStyle}>
      <div role="tablist" onKeyDown={handleKeyDown} style={{ display: "flex", gap: "8px", ...hostileStyle }}>
        {tabs.map((tab) => {
          const isActive = tab.value === value;
          return (
            <button
              key={tab.value}
              role="tab"
              aria-selected={isActive}
              aria-controls={`panel-${tab.value}`}
              id={`tab-${tab.value}`}
              tabIndex={isActive ? 0 : -1}
              className="fp-tab"
              ref={(el) => {
                if (el) tabRefs.current.set(tab.value, el);
                else tabRefs.current.delete(tab.value);
              }}
              onClick={() => onValueChange(tab.value)}
              style={{
                padding: "8px 12px",
                borderBottom: isActive ? "2px solid var(--color-accent)" : "2px solid transparent",
                background: isActive ? "var(--color-muted)" : "transparent",
                color: "inherit",
                font: "inherit",
                cursor: "pointer",
                borderRadius: "4px",
                overflowWrap: "anywhere",
                maxWidth: "100%",
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      {tabs.map((tab) => {
        const isActive = tab.value === value;
        if (!isActive) return null;
        return (
          <div
            key={tab.value}
            role="tabpanel"
            id={`panel-${tab.value}`}
            aria-labelledby={`tab-${tab.value}`}
            style={{ padding: "12px 0", ...hostileStyle }}
          >
            {tab.content}
          </div>
        );
      })}
      {/* keep activeContent fallback for single panel rendering */}
      {tabs.length === 0 ? null : null}
    </div>
  );
}
