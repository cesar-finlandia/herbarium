"use client";
// A cookie notice that tells the truth: this product sets only the cookies it needs, so Accept and Reject change nothing about what is
// set. Both dismiss the notice and remember the choice on this device. Nothing is pre-selected, no choice is nudged, and the notice is
// never rendered without a link to the privacy policy.
import * as React from "react";
import { Button } from "../primitives/Button.js";
import { LOGIN_STRINGS_EN } from "./strings.js";
import type { CookieConsentProps } from "./types.js";
import { ensureAuthStyle } from "./parts.js";

const CONSENT_STYLE_ID = "fpl-consent-style";
const CONSENT_STYLE =
  ".fpl-consent{position:fixed;left:16px;right:16px;bottom:16px;max-width:560px;margin:0 auto;padding:16px;" +
  "background:var(--color-bg, #ffffff);color:var(--color-fg, #1c1a17);border:1px solid var(--color-border, #d8d3c8);border-radius:12px;" +
  "box-shadow:0 8px 24px rgba(0,0,0,0.12);display:flex;flex-direction:column;gap:12px;z-index:50;" +
  "font-family:system-ui,-apple-system,'Segoe UI',Arial,sans-serif}" +
  ".fpl-consent-actions{display:flex;gap:8px;flex-wrap:wrap}" +
  "@media (prefers-reduced-motion: reduce){.fpl-consent{transition:none}}";

function ensureConsentStyle(): void {
  if (typeof document === "undefined") return;
  if (document.getElementById(CONSENT_STYLE_ID)) return;
  const s = document.createElement("style");
  s.id = CONSENT_STYLE_ID;
  s.textContent = CONSENT_STYLE;
  document.head.appendChild(s);
}

// The only thing remembered is the person's answer, on this device. Private windows and blocked storage must not break the page.
function readChoice(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeChoice(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // The notice simply asks again next time.
  }
}

export function CookieConsent(props: CookieConsentProps): JSX.Element | null {
  const strings = props.strings ?? LOGIN_STRINGS_EN;
  const [state, setState] = React.useState<"unknown" | "ask" | "done">("unknown");
  React.useEffect(() => {
    setState(readChoice(props.storageKey) === null ? "ask" : "done");
  }, [props.storageKey]);
  if (props.privacyUrl === "" || state !== "ask") return null;
  if (typeof document !== "undefined") {
    ensureAuthStyle();
    ensureConsentStyle();
  }
  const choose = (choice: "accepted" | "rejected"): void => {
    writeChoice(props.storageKey, choice);
    setState("done");
    props.onChoice?.(choice);
  };
  return (
    <section className="fpl-consent" role="region" aria-labelledby="fpl-consent-title" data-testid="cookie-consent">
      <h2 id="fpl-consent-title" style={{ fontSize: "16px", fontWeight: 600, margin: 0 }}>
        {strings.consentTitle}
      </h2>
      <p className="fpl-note">
        {strings.consentBody(props.brandName)} <a href={props.privacyUrl}>{strings.privacyLabel}</a>.
      </p>
      <div className="fpl-consent-actions">
        <Button variant="secondary" onClick={() => choose("rejected")}>
          {strings.consentReject}
        </Button>
        <Button variant="secondary" onClick={() => choose("accepted")}>
          {strings.consentAccept}
        </Button>
      </div>
    </section>
  );
}
