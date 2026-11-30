// The light/dark switch every product puts at the trailing edge of its app bar.
// Binds product-ui.spec.md section 4 (theme switch).
import * as React from "react";
import { applyTheme } from "./theme.js";

export interface ModeToggleProps {
  storageKey: string;
  label?: string;
}

function SunIcon(): JSX.Element {
  return (
    <svg data-icon="sun" className="k-toggle-icon" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <circle cx="8" cy="8" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <g stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
        <line x1="8" y1="0.8" x2="8" y2="2.6" />
        <line x1="8" y1="13.4" x2="8" y2="15.2" />
        <line x1="0.8" y1="8" x2="2.6" y2="8" />
        <line x1="13.4" y1="8" x2="15.2" y2="8" />
        <line x1="2.9" y1="2.9" x2="4.2" y2="4.2" />
        <line x1="11.8" y1="11.8" x2="13.1" y2="13.1" />
        <line x1="2.9" y1="13.1" x2="4.2" y2="11.8" />
        <line x1="11.8" y1="4.2" x2="13.1" y2="2.9" />
      </g>
    </svg>
  );
}

function MoonIcon(): JSX.Element {
  return (
    <svg data-icon="moon" className="k-toggle-icon" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path
        d="M13.2 9.6A5.4 5.4 0 0 1 6.4 2.8a5.4 5.4 0 1 0 6.8 6.8Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ModeToggle(props: ModeToggleProps): JSX.Element {
  const { storageKey, label = "Dark mode" } = props;
  const [dark, setDark] = React.useState(false);
  React.useEffect(() => {
    try {
      setDark(document.documentElement.getAttribute("data-theme") === "dark");
    } catch {
      /* outside a browser the switch starts in light */
    }
  }, []);
  const flip = () => {
    const next = !dark;
    applyTheme(next ? "dark" : "light", storageKey);
    setDark(next);
  };
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      data-theme-toggle
      data-dark={dark ? "true" : "false"}
      aria-label={label}
      className="k-toggle"
      onClick={flip}
    >
      <span className="k-toggle-pill" aria-hidden="true">
        <SunIcon />
        <MoonIcon />
        <span data-thumb className="k-toggle-thumb" />
      </span>
    </button>
  );
}
