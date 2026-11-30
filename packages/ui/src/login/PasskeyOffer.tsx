"use client";
import * as React from "react";
import { Button } from "../primitives/Button.js";
import { LOGIN_STRINGS_EN } from "./strings.js";
import type { PasskeyOfferProps } from "./types.js";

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

export function PasskeyOffer(props: PasskeyOfferProps): JSX.Element {
  if (typeof document !== "undefined") ensureLoginStyle();
  const strings = props.strings ?? LOGIN_STRINGS_EN;
  return (
    <aside aria-labelledby="fpl-offer-title">
      <h2 id="fpl-offer-title" style={{ fontSize: "20px", fontWeight: 600 }}>
        {strings.offerTitle}
      </h2>
      <p style={{ fontSize: "14px", lineHeight: 1.5 }}>{strings.offerBody}</p>
      <Button disabled={props.busy} onClick={props.onEnrol}>
        {strings.offerEnrol}
      </Button>
      <Button variant="ghost" disabled={props.busy} onClick={props.onDismiss}>
        {strings.offerDismiss}
      </Button>
    </aside>
  );
}
