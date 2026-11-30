"use client";
import * as React from "react";
import { Button } from "../primitives/Button.js";
import { Dialog } from "../primitives/Dialog.js";
import { LOGIN_STRINGS_EN } from "./strings.js";
import type { StepUpPanelProps } from "./types.js";
import { runAuthentication, ceremonyMessage } from "./passkey.js";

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

export function StepUpPanel(props: StepUpPanelProps): JSX.Element | null {
  if (typeof document !== "undefined") ensureLoginStyle();
  const strings = props.strings ?? LOGIN_STRINGS_EN;
  const [code, setCode] = React.useState("");

  if (!props.open) return null;

  const showPasskey = props.methods.includes("passkey") && props.passkey !== null;
  const showEmail = props.methods.includes("email_code");

  const runPasskeyNow = (): void => {
    if (props.passkey === null) return;
    runAuthentication(props.passkey, { conditional: false }).catch((e: unknown) => {
      props.onPasskeyFailed(ceremonyMessage(e));
    });
  };

  const choices = (
    <>
      {showPasskey ? (
        <Button variant="secondary" onClick={runPasskeyNow}>
          {strings.stepPasskey}
        </Button>
      ) : null}
      {showEmail ? (
        <Button variant="secondary" onClick={props.onSendCode}>
          {strings.stepEmail}
        </Button>
      ) : null}
      <Button variant="ghost" onClick={props.onClose}>
        {strings.stepCancel}
      </Button>
    </>
  );

  const codeForm = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        props.onSubmitCode(code);
      }}
    >
      <label htmlFor="fpl-stepup-code" style={{ fontSize: "14px", fontWeight: 500 }}>
        {strings.codeLabel}
      </label>
      <input
        id="fpl-stepup-code"
        name="code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9 \-]*"
        maxLength={14}
        aria-label={strings.codeLabel}
        className="fpl-code"
        value={code}
        onChange={(e) => setCode(e.target.value)}
      />
      <Button type="submit" loading={props.phase === "verifying"}>
        {props.phase === "verifying" ? strings.signingIn : strings.signInButton}
      </Button>
      {props.resendInSeconds > 0 ? (
        <Button variant="secondary" disabled>
          {strings.resendWait(props.resendInSeconds)}
        </Button>
      ) : (
        <Button variant="secondary" onClick={props.onSendCode}>
          {strings.resend}
        </Button>
      )}
    </form>
  );

  return (
    <Dialog
      open={props.open}
      title={strings.stepTitle}
      description={strings.stepBody}
      onOpenChange={(o) => {
        if (!o) props.onClose();
      }}
    >
      {props.phase === "choose" || props.phase === "failed" ? (
        <>
          {props.phase === "failed" && props.errorMessage !== null ? (
            <p role="alert" style={{ fontSize: "14px", lineHeight: 1.5 }}>
              {props.errorMessage}
            </p>
          ) : null}
          {choices}
        </>
      ) : null}
      {props.phase === "sending" ? <Button loading>{strings.stepEmail}</Button> : null}
      {props.phase === "code" || props.phase === "verifying" ? codeForm : null}
    </Dialog>
  );
}
