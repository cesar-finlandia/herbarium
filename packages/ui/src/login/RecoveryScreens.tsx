"use client";
// The confirmation, forgot-password and reset-password screens (R4, R5). Each one links its siblings: no terminal state lacks a way on.
import * as React from "react";
import { Button } from "../primitives/Button.js";
import { Input } from "../primitives/Input.js";
import { LOGIN_STRINGS_EN } from "./strings.js";
import type { ActivateScreenProps, ForgotScreenProps, ResetScreenProps } from "./types.js";
import { ensureAuthStyle, useInputAttributes } from "./parts.js";

function Shell(props: { testId: string; title: string; children: React.ReactNode }): JSX.Element {
  return (
    <main className="fpl-form" data-testid={props.testId} style={{ maxWidth: 420 }}>
      <h1 style={{ fontSize: "28px", fontWeight: 600, lineHeight: 1.2, margin: 0 }}>{props.title}</h1>
      {props.children}
    </main>
  );
}

function alertText(
  strings: typeof LOGIN_STRINGS_EN,
  phase: string,
  errorMessage: string | null,
  retryAfterSeconds: number | null,
): string | null {
  if (phase === "rate_limited") {
    return retryAfterSeconds !== null ? strings.rateLimitedIn(retryAfterSeconds) : strings.rateLimited;
  }
  if (phase === "provider_outage") return strings.outage;
  return errorMessage;
}

function Links(props: { items: Array<{ key: string; node: React.ReactNode }> }): JSX.Element | null {
  if (props.items.length === 0) return null;
  return (
    <nav className="fpl-links">
      {props.items.map((i) => (
        <span key={i.key}>{i.node}</span>
      ))}
    </nav>
  );
}

/** Dedicated confirmation screen: idle (email form), sent (check your inbox, resend under a 60 second cooldown), activated. */
export function ActivateScreen(props: ActivateScreenProps): JSX.Element {
  if (typeof document !== "undefined") ensureAuthStyle();
  const strings = props.strings ?? LOGIN_STRINGS_EN;
  const [email, setEmail] = React.useState(props.email);
  React.useEffect(() => setEmail(props.email), [props.email]);
  useInputAttributes({ "fpl-activate-email": { autocomplete: "email", name: "email", spellcheck: "false" } });
  const alert = alertText(strings, props.phase, props.errorMessage, props.retryAfterSeconds);

  if (props.phase === "activated") {
    return (
      <Shell testId="activate" title={strings.activatedTitle}>
        <p className="fpl-note">{strings.activatedBody}</p>
        {props.links.login !== undefined ? (
          <a className="fpl-linkbutton" href={props.links.login} data-testid="go-to-login">
            {strings.goToLogin}
          </a>
        ) : null}
      </Shell>
    );
  }

  if (props.phase === "sent") {
    return (
      <Shell testId="activate" title={strings.activateSentTitle}>
        <p className="fpl-note" role="status">
          {strings.activateSentBody}
        </p>
        {alert !== null ? (
          <p role="alert" className="fpl-alert">
            {alert}
          </p>
        ) : null}
        {props.resendInSeconds > 0 ? (
          <Button variant="secondary" disabled>
            {strings.activateResendWait(props.resendInSeconds)}
          </Button>
        ) : (
          <Button variant="secondary" onClick={props.onResend}>
            {strings.activateResend}
          </Button>
        )}
        <Button variant="ghost" onClick={props.onChangeEmail}>
          {strings.changeEmail}
        </Button>
        <Links
          items={[
            ...(props.links.login !== undefined
              ? [{ key: "login", node: <a href={props.links.login}>{strings.backToLogin}</a> }]
              : []),
          ]}
        />
      </Shell>
    );
  }

  return (
    <Shell testId="activate" title={strings.activateTitle}>
      <p className="fpl-note">{strings.activateBody}</p>
      {alert !== null ? (
        <p role="alert" className="fpl-alert">
          {alert}
        </p>
      ) : null}
      <form
        className="fpl-stack"
        onSubmit={(e) => {
          e.preventDefault();
          props.onSubmit(email.trim());
        }}
      >
        <Input id="fpl-activate-email" type="email" label={strings.emailLabel} required value={email} onChange={setEmail} />
        <Button type="submit" loading={props.phase === "sending"}>
          {props.phase === "sending" ? strings.activateSending : strings.activateSend}
        </Button>
      </form>
      <Links
        items={[
          ...(props.links.login !== undefined ? [{ key: "login", node: <a href={props.links.login}>{strings.backToLogin}</a> }] : []),
          ...(props.links.signup !== undefined
            ? [{ key: "signup", node: <span>{strings.newHere} <a href={props.links.signup}>{strings.createAccountLink}</a></span> }]
            : []),
        ]}
      />
    </Shell>
  );
}

/** Forgot-password request: an email field, and an always-the-same answer afterwards. */
export function ForgotScreen(props: ForgotScreenProps): JSX.Element {
  if (typeof document !== "undefined") ensureAuthStyle();
  const strings = props.strings ?? LOGIN_STRINGS_EN;
  const [email, setEmail] = React.useState(props.email);
  React.useEffect(() => setEmail(props.email), [props.email]);
  useInputAttributes({ "fpl-forgot-email": { autocomplete: "username", name: "email", spellcheck: "false" } });
  const alert = alertText(strings, props.phase, props.errorMessage, props.retryAfterSeconds);
  const back = props.links.login !== undefined ? [{ key: "login", node: <a href={props.links.login}>{strings.backToLogin}</a> }] : [];

  if (props.phase === "sent") {
    return (
      <Shell testId="forgot" title={strings.forgotSentTitle}>
        <p className="fpl-note" role="status">
          {strings.forgotSentBody}
        </p>
        {alert !== null ? (
          <p role="alert" className="fpl-alert">
            {alert}
          </p>
        ) : null}
        {props.resendInSeconds > 0 ? (
          <Button variant="secondary" disabled>
            {strings.activateResendWait(props.resendInSeconds)}
          </Button>
        ) : (
          <Button variant="secondary" onClick={props.onResend}>
            {strings.activateResend}
          </Button>
        )}
        <Button variant="ghost" onClick={props.onChangeEmail}>
          {strings.changeEmail}
        </Button>
        <Links items={back} />
      </Shell>
    );
  }

  return (
    <Shell testId="forgot" title={strings.forgotTitle}>
      <p className="fpl-note">{strings.forgotBody}</p>
      {alert !== null ? (
        <p role="alert" className="fpl-alert">
          {alert}
        </p>
      ) : null}
      <form
        className="fpl-stack"
        onSubmit={(e) => {
          e.preventDefault();
          props.onSubmit(email.trim());
        }}
      >
        <Input id="fpl-forgot-email" type="email" label={strings.emailLabel} required value={email} onChange={setEmail} />
        <Button type="submit" loading={props.phase === "sending"}>
          {props.phase === "sending" ? strings.activateSending : strings.forgotSend}
        </Button>
      </form>
      <Links
        items={[
          ...back,
          ...(props.links.signup !== undefined
            ? [{ key: "signup", node: <span>{strings.newHere} <a href={props.links.signup}>{strings.createAccountLink}</a></span> }]
            : []),
        ]}
      />
    </Shell>
  );
}

/** Reset-password: new and repeated password with live match validation; an expired link is a message beside the form. */
export function ResetScreen(props: ResetScreenProps): JSX.Element {
  if (typeof document !== "undefined") ensureAuthStyle();
  const strings = props.strings ?? LOGIN_STRINGS_EN;
  const [password, setPassword] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [touched, setTouched] = React.useState(false);
  useInputAttributes({
    "fpl-reset-password": { autocomplete: "new-password", name: "newPassword" },
    "fpl-reset-confirm": { autocomplete: "new-password", name: "passwordConfirm" },
  });
  const login = props.links.login !== undefined ? [{ key: "login", node: <a href={props.links.login}>{strings.backToLogin}</a> }] : [];

  if (props.phase === "checking") {
    return (
      <p role="status" style={{ fontSize: "16px", lineHeight: 1.5 }}>
        {strings.resetLinkLoading}
      </p>
    );
  }

  if (props.phase === "done") {
    return (
      <Shell testId="reset" title={strings.resetDoneTitle}>
        <p className="fpl-note" role="status">
          {strings.resetDoneBody}
        </p>
        {props.links.login !== undefined ? (
          <a className="fpl-linkbutton" href={props.links.login} data-testid="go-to-login">
            {strings.goToLogin}
          </a>
        ) : null}
      </Shell>
    );
  }

  const mismatch = confirm.length > 0 && password !== confirm;
  const tooShort = touched && [...password].length > 0 && [...password].length < props.passwordMinLength;
  const serverField = props.fieldError;
  const passwordError =
    serverField?.field === "password" ? serverField.message : tooShort ? strings.passwordTooShort(props.passwordMinLength) : undefined;
  const confirmError =
    serverField?.field === "passwordConfirm" ? serverField.message : mismatch ? strings.passwordMismatch : undefined;
  const alert =
    props.phase === "rate_limited" ? strings.rateLimited : props.phase === "provider_outage" ? strings.outage : props.errorMessage;
  const tokenInvalid = props.phase === "token_invalid";

  return (
    <Shell testId="reset" title={strings.resetTitle}>
      <p className="fpl-note">{strings.resetBody}</p>
      {tokenInvalid ? (
        <div className="fpl-stack">
          <p role="alert" className="fpl-alert" id="fpl-reset-token-error">
            {strings.resetTokenInvalid}
          </p>
          {props.links.forgot !== undefined ? <a href={props.links.forgot}>{strings.resetRequestNew}</a> : null}
        </div>
      ) : null}
      {alert !== null && alert !== undefined && !tokenInvalid ? (
        <p role="alert" className="fpl-alert">
          {alert}
        </p>
      ) : null}
      <form
        className="fpl-stack"
        aria-describedby={tokenInvalid ? "fpl-reset-token-error" : undefined}
        onSubmit={(e) => {
          e.preventDefault();
          setTouched(true);
          if (mismatch) return;
          props.onSubmit({ newPassword: password, passwordConfirm: confirm });
        }}
      >
        <Input
          id="fpl-reset-password"
          type="password"
          label={strings.resetNewLabel}
          required
          value={password}
          onChange={(v) => {
            setPassword(v);
            setTouched(true);
          }}
          error={passwordError}
        />
        <p className="fpl-note">{strings.passwordHint(props.passwordMinLength)}</p>
        <Input
          id="fpl-reset-confirm"
          type="password"
          label={strings.resetRepeatLabel}
          required
          value={confirm}
          onChange={setConfirm}
          error={confirmError}
        />
        <Button type="submit" loading={props.phase === "saving"} disabled={tokenInvalid}>
          {props.phase === "saving" ? strings.resetSaving : strings.resetSubmit}
        </Button>
      </form>
      <Links items={login} />
    </Shell>
  );
}
