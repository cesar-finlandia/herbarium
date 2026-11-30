"use client";
import * as React from "react";
import { Button } from "../primitives/Button.js";
import { Checkbox } from "../primitives/Checkbox.js";
import { LOGIN_STRINGS_EN } from "./strings.js";
import type { LinkLandingProps } from "./types.js";
import { formatUtc } from "./format.js";

const STYLE_ID = "fpl-login-style";
const STYLE_TEXT =
  ".fpl-form{display:flex;flex-direction:column;gap:16px;max-width:420px}" +
  ".fpl-code{font-size:32px;font-variant-numeric:tabular-nums;letter-spacing:0.12em;width:100%;box-sizing:border-box}" +
  ".fpl-or{text-align:center}" +
  ".fpl-details{display:grid;gap:4px}" +
  ".fpl-section{padding:16px 0;border-top:1px solid var(--color-border, #d8d3c8)}" +
  "@media (prefers-reduced-motion: reduce){.fpl-form,.fpl-code,.fpl-or,.fpl-details,.fpl-section{transition:none}}";

function ensureLoginStyle(): void {
  if (typeof document === "undefined") return;
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement("style");
  s.id = STYLE_ID;
  s.textContent = STYLE_TEXT;
  document.head.appendChild(s);
}

export function LinkLanding(props: LinkLandingProps): JSX.Element {
  if (typeof document !== "undefined") ensureLoginStyle();
  const strings = props.strings ?? LOGIN_STRINGS_EN;
  const activate = props.kind === "activate";

  if (props.phase === "loading") {
    return (
      <p role="status" style={{ fontSize: "16px", lineHeight: 1.5 }}>
        {strings.linkLoading}
      </p>
    );
  }

  if (props.phase === "ready" || props.phase === "exchanging") {
    const preview = props.preview;
    const format = props.formatDate ?? formatUtc;
    return (
      <main className="fpl-form" data-testid="link-landing" style={{ maxWidth: 420 }}>
        <h1 style={{ fontSize: "28px", fontWeight: 600, lineHeight: 1.2, margin: 0 }}>
          {activate ? strings.activateLinkTitle : strings.linkTitle}
        </h1>
        {preview !== null ? (
          <>
            <p style={{ fontSize: "16px", lineHeight: 1.5 }}>
              {activate ? strings.activateLinkBody(props.brandName, preview.emailMasked) : strings.linkBody(props.brandName, preview.emailMasked)}
            </p>
            <dl className="fpl-details">
              <div>
                <dt style={{ fontSize: "13px" }}>{strings.linkRequested}</dt>
                <dd style={{ fontSize: "13px", margin: 0 }}>{format(preview.requestedAt)}</dd>
              </div>
              <div>
                <dt style={{ fontSize: "13px" }}>{strings.linkCountry}</dt>
                <dd style={{ fontSize: "13px", margin: 0 }}>{preview.country ?? strings.linkUnknown}</dd>
              </div>
              <div>
                <dt style={{ fontSize: "13px" }}>{strings.linkBrowser}</dt>
                <dd style={{ fontSize: "13px", margin: 0 }}>{preview.browser}</dd>
              </div>
            </dl>
          </>
        ) : null}
        <p style={{ fontSize: "16px", lineHeight: 1.5 }}>{activate ? strings.activateLinkQuestion : strings.linkQuestion}</p>
        {props.onRememberChange !== undefined ? (
          <Checkbox
            id="fpl-link-remember"
            label={strings.rememberLabel}
            checked={props.remember === true}
            onCheckedChange={props.onRememberChange}
          />
        ) : null}
        {props.phase === "ready" ? (
          <Button onClick={props.onContinue}>{activate ? strings.activateLinkYes : strings.linkYes}</Button>
        ) : (
          <Button loading>{strings.signingIn}</Button>
        )}
        <p style={{ fontSize: "14px", lineHeight: 1.5 }}>{activate ? strings.activateLinkNotYou : strings.linkNotYou}</p>
      </main>
    );
  }

  if (props.phase === "invalid") {
    return (
      <main className="fpl-form" data-testid="link-landing" style={{ maxWidth: 420 }}>
        <p role="alert" style={{ fontSize: "14px", lineHeight: 1.5 }}>
          {props.invalidMessage ?? strings.linkInvalid}
        </p>
        <a href={props.signInHref}>{strings.linkBack}</a>
      </main>
    );
  }

  return (
    <p role="status" style={{ fontSize: "16px", lineHeight: 1.5 }}>
      {strings.successTitle}
    </p>
  );
}
