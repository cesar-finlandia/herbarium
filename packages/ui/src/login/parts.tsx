"use client";
// Shared pieces of the login screens: the style block, attribute helper, the legal line, the "More options" disclosure.
import * as React from "react";
import type { LoginStrings } from "./strings.js";

const AUTH_STYLE_ID = "fpl-auth-style";
const AUTH_STYLE_TEXT =
  // The page column is repeated here because the recovery screens do not load the sign-in screen's style block.
  ".fpl-form{display:flex;flex-direction:column;gap:16px;max-width:420px}" +
  ".fpl-stack{display:flex;flex-direction:column;gap:12px}" +
  ".fpl-fill>button,.fpl-fill>a{width:100%;box-sizing:border-box}" +
  ".fpl-field{display:flex;flex-direction:column;gap:4px}" +
  ".fpl-form .fpl-or{margin:0;font-size:14px}" +
  // The code fields are plain inputs (a numeric code must stay one pasteable field); they take the same tokens as the kit's Input.
  ".fpl-code{padding:8px 12px;border-radius:8px;border:1px solid var(--color-border, #d8d3c8);background:var(--color-bg, #ffffff);color:var(--color-fg, #1c1a17)}" +
  ".fpl-code:focus-visible{outline:2px solid var(--color-accent, #0A7C6E);outline-offset:2px}" +
  ".fpl-row{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}" +
  ".fpl-row>.fpl-grow{flex:1 1 auto}" +
  ".fpl-links{display:flex;flex-direction:column;gap:6px;font-size:14px;line-height:1.5}" +
  ".fpl-legal{font-size:13px;line-height:1.5;margin:0}" +
  ".fpl-legal-strong{font-size:14px}" +
  ".fpl-disclosure>summary,.fpl-more-toggle{cursor:pointer}" +
  ".fpl-more-toggle{background:transparent;border:0;padding:4px 0;color:var(--color-fg, #1c1a17);font:inherit;text-decoration:underline;text-underline-offset:3px;text-align:left}" +
  ".fpl-more-toggle:focus-visible{outline:2px solid var(--color-accent, #0A7C6E);outline-offset:2px}" +
  ".fpl-more-panel{display:flex;flex-direction:column;gap:8px;padding-top:4px}" +
  ".fpl-linkbutton{display:inline-flex;align-items:center;justify-content:center;min-height:36px;padding:8px 16px;box-sizing:border-box;border-radius:8px;background:var(--color-accent, #0A7C6E);color:var(--color-accent-contrast, #ffffff);border:1px solid var(--color-accent, #0A7C6E);font-size:14px;text-decoration:none}" +
  ".fpl-linkbutton:focus-visible{outline:2px solid var(--color-accent, #0A7C6E);outline-offset:2px}" +
  ".fpl-secret{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:16px;letter-spacing:0.06em;overflow-wrap:anywhere}" +
  ".fpl-codes{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px;list-style:none;padding:0;margin:0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:15px}" +
  ".fpl-alert{margin:0;font-size:14px;line-height:1.5;color:var(--color-danger, #b33835)}" +
  ".fpl-note{margin:0;font-size:14px;line-height:1.5}" +
  "@media (prefers-reduced-motion: reduce){.fpl-stack,.fpl-row,.fpl-more-panel{transition:none}}";

export function ensureAuthStyle(): void {
  if (typeof document === "undefined") return;
  if (document.getElementById(AUTH_STYLE_ID)) return;
  const s = document.createElement("style");
  s.id = AUTH_STYLE_ID;
  s.textContent = AUTH_STYLE_TEXT;
  document.head.appendChild(s);
}

/**
 * The shared primitives render a bare input, so the attributes password managers and phones look for (autocomplete, inputmode,
 * name, spellcheck) are set on the element after it renders. The ids are fixed by the screens.
 */
export function useInputAttributes(attrs: Record<string, Record<string, string>>): void {
  const key = JSON.stringify(attrs);
  React.useEffect(() => {
    for (const [id, map] of Object.entries(attrs)) {
      const el = document.getElementById(id);
      if (el === null) continue;
      for (const [name, value] of Object.entries(map)) el.setAttribute(name, value);
    }
  }, [key]);
}

export interface LegalLineProps {
  strings: LoginStrings;
  mode: "login" | "signup";
  termsUrl: string | undefined;
  privacyUrl: string | undefined;
}

/** The Terms and Privacy line: each link is independent and the whole line is absent when neither is set. */
export function LegalLine(props: LegalLineProps): JSX.Element | null {
  const terms = props.termsUrl !== undefined && props.termsUrl !== "" ? props.termsUrl : null;
  const privacy = props.privacyUrl !== undefined && props.privacyUrl !== "" ? props.privacyUrl : null;
  if (terms === null && privacy === null) return null;
  const s = props.strings;
  const className = props.mode === "signup" ? "fpl-legal fpl-legal-strong" : "fpl-legal";
  if (terms === null && privacy !== null) {
    return (
      <p className={className} data-testid="legal-line">
        {s.legalReadPrivacy} <a href={privacy}>{s.privacyLabel}</a>.
      </p>
    );
  }
  const lead = props.mode === "signup" ? s.legalSignUpAgree : s.legalLoginAgree;
  return (
    <p className={className} data-testid="legal-line">
      {lead} <a href={terms as string}>{s.termsLabel}</a>
      {privacy !== null ? (
        <>
          {" "}
          {s.legalAnd} <a href={privacy}>{s.privacyLabel}</a>
        </>
      ) : null}
      .
    </p>
  );
}

export interface MoreOptionsProps {
  strings: LoginStrings;
  /** The contents that are usable right now, already built; the disclosure is absent when there are none. */
  children: React.ReactNode;
  hasContent: boolean;
}

/**
 * "More options": collapsed by default, a real button with aria-expanded and no arrow character (G-09). It holds only what is
 * usable on this screen, and it is the seam where other secondary methods slot in later.
 */
export function MoreOptions(props: MoreOptionsProps): JSX.Element | null {
  const [open, setOpen] = React.useState(false);
  if (!props.hasContent) return null;
  return (
    <div className="fpl-stack" data-testid="more-options">
      <button
        type="button"
        className="fpl-more-toggle"
        aria-expanded={open}
        aria-controls="fpl-more-panel"
        onClick={() => setOpen((v) => !v)}
      >
        {props.strings.moreOptions}
      </button>
      {open ? (
        <div id="fpl-more-panel" className="fpl-more-panel">
          {props.children}
        </div>
      ) : null}
    </div>
  );
}

/** A field-level error under its field (R5): tied to the input by id, announced by assistive technology. */
export function FieldMessage(props: { id: string; message: string }): JSX.Element {
  return (
    <p id={props.id} role="alert" className="fpl-alert">
      {props.message}
    </p>
  );
}
