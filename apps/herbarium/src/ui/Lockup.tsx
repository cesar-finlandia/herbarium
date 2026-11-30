// The product lockup: the specimen label-slip mark on its tinted plate, then the wordmark in live text.
// Binds DP-UI §3.2: a 38 px accent-soft plate with radius 2 px; the mark is 24 px, currentColor set to accent.
import * as React from "react";

export interface LockupProps {
  /** False drops the wordmark (below the lockup minimum size). */
  wordmark?: boolean;
}

export function MarkGlyph(props: { size?: number }): JSX.Element {
  const size = props.size ?? 24;
  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M5 4h16l6 6v18H5z" />
      <path d="M16 24v-6" />
      <path d="M16 18l-5-5" />
      <path d="M16 18l5-5" />
      <circle cx="16" cy="24" r="1.5" fill="currentColor" />
    </svg>
  );
}

export function Lockup(props: LockupProps): JSX.Element {
  const { wordmark = true } = props;
  return (
    <span
      className="hb-lockup"
      style={{ display: "inline-flex", alignItems: "center", gap: 10 }}
    >
      <span
        aria-hidden="true"
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: 38,
          height: 38,
          borderRadius: 2,
          background: "var(--hb-accent-soft)",
          color: "var(--hb-accent)",
        }}
      >
        <MarkGlyph size={24} />
      </span>
      {wordmark ? (
        <span
          style={{
            fontFamily: "var(--hb-font-display)",
            fontWeight: 800,
            fontSize: 17,
            lineHeight: "22px",
            letterSpacing: "-0.01em",
            color: "var(--hb-text)",
          }}
        >
          Herbarium
        </span>
      ) : null}
    </span>
  );
}
