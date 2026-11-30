"use client";
import * as React from "react";
import { Button } from "../primitives/Button.js";
import { Checkbox } from "../primitives/Checkbox.js";
import { Input } from "../primitives/Input.js";
import { LOGIN_STRINGS_EN } from "./strings.js";
import type { AuthMode, SignInScreenProps } from "./types.js";
import { passkeysSupported, runAuthentication, ceremonyMessage } from "./passkey.js";
import { LegalLine, MoreOptions, ensureAuthStyle, useInputAttributes } from "./parts.js";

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

type Primary = "google" | "password" | "email" | "microsoft" | "passkey";

/** Exactly one primary action per configuration: Google when it is configured, otherwise the password form, the email form, Microsoft. */
export function primaryActionOf(input: {
  google: boolean;
  password: boolean;
  email: boolean;
  microsoft: boolean;
  passkey: boolean;
}): Primary | null {
  if (input.google) return "google";
  if (input.password) return "password";
  if (input.email) return "email";
  if (input.microsoft) return "microsoft";
  if (input.passkey) return "passkey";
  return null;
}

function AuthScreen(props: SignInScreenProps, forced?: AuthMode): JSX.Element {
  if (typeof document !== "undefined") {
    ensureLoginStyle();
    ensureAuthStyle();
  }
  const strings = props.strings ?? LOGIN_STRINGS_EN;
  const mode: AuthMode = forced ?? props.mode ?? "login";
  const signup = mode === "signup";
  const [email, setEmail] = React.useState(props.email);
  const [password, setPassword] = React.useState("");
  const [passwordConfirm, setPasswordConfirm] = React.useState("");
  const [code, setCode] = React.useState("");
  const [secondCode, setSecondCode] = React.useState("");
  const [useRecovery, setUseRecovery] = React.useState(false);
  const [localRemember, setLocalRemember] = React.useState(false);
  const remember = props.remember ?? localRemember;
  const setRemember = (v: boolean): void => {
    setLocalRemember(v);
    props.onRememberChange?.(v);
  };
  const minLength = props.passwordMinLength ?? 8;

  React.useEffect(() => {
    setEmail(props.email);
  }, [props.email]);

  const methods = props.methods;
  const hasEmail = methods.email;
  const hasPassword = methods.password === true;
  const hasGoogle = methods.google && props.onGoogle !== undefined;
  const hasMicrosoft = methods.microsoft === true && props.onMicrosoft !== undefined;
  const ceremony = props.passkey;
  const passkeyUsable = !signup && methods.passkey && ceremony !== null;
  const onlyPasskey = passkeyUsable && !hasEmail && !hasPassword && !hasGoogle && !hasMicrosoft;
  const primary = primaryActionOf({
    google: hasGoogle,
    password: hasPassword,
    email: hasEmail && !hasPassword,
    microsoft: hasMicrosoft,
    passkey: onlyPasskey,
  });

  useInputAttributes({
    "fpl-email": { autocomplete: passkeyUsable ? "username webauthn" : hasPassword ? "username" : "email", name: "email", spellcheck: "false" },
    "fpl-password": { autocomplete: signup ? "new-password" : "current-password", name: "password" },
    "fpl-password-confirm": { autocomplete: "new-password", name: "passwordConfirm" },
  });

  React.useEffect(() => {
    if (!passkeyUsable || ceremony === null || !passkeysSupported()) return;
    let live = true;
    runAuthentication(ceremony, { conditional: true }).catch((e: unknown) => {
      if (!live) return;
      if (e instanceof Error && (e.name === "NotAllowedError" || e.name === "AbortError")) return;
    });
    return () => {
      live = false;
    };
  }, [ceremony, passkeyUsable]);

  const runPasskeyNow = (): void => {
    if (props.passkey === null) return;
    runAuthentication(props.passkey, { conditional: false }).catch((e: unknown) => {
      props.onPasskeyFailed(ceremonyMessage(e));
    });
  };

  let alert: string | null = null;
  if (props.phase === "frozen") alert = strings.frozen;
  else if (props.phase === "rate_limited")
    alert = props.retryAfterSeconds !== null ? strings.rateLimitedIn(props.retryAfterSeconds) : strings.rateLimited;
  else if (props.phase === "provider_outage") alert = strings.outage;
  else if (props.errorMessage !== null) alert = props.errorMessage;

  const title = signup ? strings.signUpTitle(props.brandName) : strings.signInTitle(props.brandName);
  const lead = signup ? strings.signUpLead : strings.signInLead;
  const links = props.links ?? {};
  const fieldError = props.fieldError ?? null;
  const errorFor = (field: "email" | "password" | "passwordConfirm"): string | undefined =>
    fieldError !== null && fieldError.field === field ? fieldError.message : undefined;

  const submitEmailCode = (): void => {
    const el = typeof document === "undefined" ? null : (document.getElementById("fpl-email") as HTMLInputElement | null);
    if (el !== null && !el.reportValidity()) return;
    props.onSubmitEmail(email.trim());
  };

  const inviteOnly = signup && props.signUpPolicy === "invite_only";

  const alertNode =
    alert !== null ? (
      <div className="fpl-stack">
        <p role="alert" className="fpl-alert">
          {alert}
        </p>
        {props.phase === "not_activated" && props.onResendConfirmation !== undefined ? (
          props.confirmationResent === true ? (
            <p role="status" className="fpl-note">
              {strings.confirmationSent}
            </p>
          ) : (
            <div className="fpl-fill">
              <Button variant="secondary" onClick={props.onResendConfirmation}>
                {strings.resendConfirmation}
              </Button>
            </div>
          )
        ) : null}
      </div>
    ) : null;

  const busyPassword = props.phase === "signing_in" || (props.phase === "sending" && hasPassword);
  const busyEmail = props.phase === "sending" && !hasPassword;

  const googleNode = hasGoogle ? (
    <div className="fpl-fill">
      <Button variant={primary === "google" ? "primary" : "secondary"} onClick={props.onGoogle}>
        {strings.continueGoogle}
      </Button>
    </div>
  ) : null;

  const microsoftNode = hasMicrosoft ? (
    <div className="fpl-fill">
      <Button variant={primary === "microsoft" ? "primary" : "secondary"} onClick={() => props.onMicrosoft?.()}>
        {strings.continueMicrosoft}
      </Button>
    </div>
  ) : null;

  const rememberNode = (
    <Checkbox id="fpl-remember" label={strings.rememberLabel} checked={remember} onCheckedChange={setRemember} />
  );

  const passwordForm = hasPassword ? (
    <form
      className="fpl-stack"
      noValidate={false}
      onSubmit={(e) => {
        e.preventDefault();
        props.onSubmitPassword?.({ email: email.trim(), password, passwordConfirm });
      }}
    >
      <Input id="fpl-email" type="email" label={strings.emailLabel} required value={email} onChange={setEmail} error={errorFor("email")} />
      <Input
        id="fpl-password"
        type="password"
        label={strings.passwordLabel}
        required
        value={password}
        onChange={setPassword}
        error={errorFor("password")}
      />
      {signup ? <p className="fpl-note">{strings.passwordHint(minLength)}</p> : null}
      {signup ? (
        <Input
          id="fpl-password-confirm"
          type="password"
          label={strings.passwordConfirmLabel}
          required
          value={passwordConfirm}
          onChange={setPasswordConfirm}
          error={errorFor("passwordConfirm")}
        />
      ) : null}
      {!signup && links.forgot !== undefined ? (
        <p className="fpl-note">
          <a href={links.forgot}>{strings.passwordForgot}</a>
        </p>
      ) : null}
      {signup ? <LegalLine strings={strings} mode="signup" termsUrl={props.termsUrl} privacyUrl={props.privacyUrl} /> : null}
      <div className="fpl-row">
        {rememberNode}
        <Button type="submit" variant={primary === "password" ? "primary" : "secondary"} loading={busyPassword}>
          {busyPassword ? (signup ? strings.creatingAccount : strings.signingIn) : signup ? strings.signUpButton : strings.signInButton}
        </Button>
      </div>
      {hasEmail ? (
        <div className="fpl-fill">
          <Button variant="ghost" onClick={submitEmailCode}>
            {signup ? strings.signUpCodeInstead : strings.codeInstead}
          </Button>
        </div>
      ) : null}
    </form>
  ) : null;

  const emailForm =
    !hasPassword && hasEmail ? (
      <form
        className="fpl-stack"
        onSubmit={(e) => {
          e.preventDefault();
          props.onSubmitEmail(email.trim());
        }}
      >
        <Input id="fpl-email" type="email" label={strings.emailLabel} required value={email} onChange={setEmail} error={errorFor("email")} />
        <p className="fpl-note">{signup ? strings.signUpLead : strings.emailHint}</p>
        {signup ? <LegalLine strings={strings} mode="signup" termsUrl={props.termsUrl} privacyUrl={props.privacyUrl} /> : null}
        <div className="fpl-row">
          {rememberNode}
          <Button type="submit" variant={primary === "email" ? "primary" : "secondary"} loading={busyEmail}>
            {busyEmail ? strings.sendingCode : strings.continueEmail}
          </Button>
        </div>
      </form>
    ) : null;

  const formNode = passwordForm ?? emailForm;

  const passkeyNode = passkeyUsable ? (
    <div className="fpl-fill">
      <Button variant={onlyPasskey ? "primary" : "secondary"} onClick={runPasskeyNow}>
        {strings.usePasskey}
      </Button>
    </div>
  ) : null;

  const help = props.supportUrl !== "" ? props.supportUrl : null;
  const moreContent = (
    <>
      {!onlyPasskey ? passkeyNode : null}
      {help !== null ? <a href={help}>{signup ? strings.helpSigningUp : strings.helpSigningIn}</a> : null}
    </>
  );
  const moreHasContent = (passkeyUsable && !onlyPasskey) || help !== null;

  const siblingLinks: JSX.Element[] = [];
  if (signup) {
    if (links.login !== undefined) {
      siblingLinks.push(
        <span key="login">
          {strings.haveAccount} <a href={links.login}>{strings.signInLink}</a>
        </span>,
      );
    }
  } else {
    if (props.signUpPolicy !== "invite_only" && links.signup !== undefined) {
      siblingLinks.push(
        <span key="signup">
          {strings.newHere} <a href={links.signup}>{strings.createAccountLink}</a>
        </span>,
      );
    }
    if (hasPassword && links.activate !== undefined) {
      siblingLinks.push(
        <span key="activate">
          {strings.noConfirmationLink} <a href={links.activate}>{strings.resendConfirmationLink}</a>
        </span>,
      );
    }
  }

  const mainBody = (
    <>
      {alertNode}
      {onlyPasskey ? passkeyNode : null}
      {googleNode}
      {googleNode !== null && formNode !== null ? <p className="fpl-or">{strings.or}</p> : null}
      {formNode}
      {microsoftNode !== null && (googleNode !== null || formNode !== null) ? <p className="fpl-or">{strings.or}</p> : null}
      {microsoftNode}
      <MoreOptions strings={strings} hasContent={moreHasContent}>
        {moreContent}
      </MoreOptions>
      {!signup || formNode === null ? (
        <LegalLine strings={strings} mode={signup ? "signup" : "login"} termsUrl={props.termsUrl} privacyUrl={props.privacyUrl} />
      ) : null}
      {siblingLinks.length > 0 ? (
        <nav className="fpl-links" aria-label={title}>
          {siblingLinks}
        </nav>
      ) : null}
    </>
  );

  const codeForm =
    props.phase === "code" || props.phase === "verifying" ? (
      <form
        className="fpl-stack"
        onSubmit={(e) => {
          e.preventDefault();
          props.onSubmitCode(code);
        }}
      >
        <h2 style={{ fontSize: "20px", fontWeight: 600, margin: 0 }}>
          {props.codeKind === "signup" ? strings.confirmCodeTitle : strings.codeTitle}
        </h2>
        <p style={{ fontSize: "16px", lineHeight: 1.5 }}>
          {props.codeKind === "signup" ? strings.confirmCodeBody(props.email) : strings.codeBody(props.email)}
        </p>
        <label htmlFor="fpl-code" style={{ fontSize: "14px", fontWeight: 500 }}>
          {strings.codeLabel}
        </label>
        <input
          id="fpl-code"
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
          {props.phase === "verifying" ? strings.signingIn : props.codeKind === "signup" ? strings.confirmButton : strings.signInButton}
        </Button>
        {props.resendInSeconds > 0 ? (
          <Button variant="secondary" disabled>
            {strings.resendWait(props.resendInSeconds)}
          </Button>
        ) : (
          <Button variant="secondary" onClick={props.onResend}>
            {strings.resend}
          </Button>
        )}
        <Button variant="ghost" onClick={props.onChangeEmail}>
          {strings.changeEmail}
        </Button>
      </form>
    ) : null;

  const verifyingSecond = props.phase === "second_factor_verifying";
  const secondFactorForm =
    props.phase === "second_factor" || verifyingSecond ? (
      <form
        className="fpl-stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (useRecovery) props.onSubmitSecondFactor?.({ recoveryCode: secondCode.trim() });
          else props.onSubmitSecondFactor?.({ code: secondCode.replace(/[\s-]/g, "") });
        }}
      >
        <h2 style={{ fontSize: "20px", fontWeight: 600, margin: 0 }}>{strings.secondFactorTitle}</h2>
        <p style={{ fontSize: "16px", lineHeight: 1.5 }}>{useRecovery ? strings.recoveryBody : strings.secondFactorBody}</p>
        <label htmlFor="fpl-second-factor" style={{ fontSize: "14px", fontWeight: 500 }}>
          {useRecovery ? strings.recoveryLabel : strings.secondFactorLabel}
        </label>
        <input
          id="fpl-second-factor"
          name={useRecovery ? "recoveryCode" : "code"}
          type="text"
          inputMode={useRecovery ? "text" : "numeric"}
          autoComplete={useRecovery ? "off" : "one-time-code"}
          autoCapitalize="none"
          spellCheck={false}
          maxLength={useRecovery ? 16 : 10}
          aria-label={useRecovery ? strings.recoveryLabel : strings.secondFactorLabel}
          className="fpl-code"
          value={secondCode}
          onChange={(e) => setSecondCode(e.target.value)}
        />
        <Button type="submit" loading={verifyingSecond}>
          {verifyingSecond ? strings.secondFactorVerifying : strings.secondFactorSubmit}
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            setUseRecovery((v) => !v);
            setSecondCode("");
          }}
        >
          {useRecovery ? strings.useAuthenticator : strings.useRecoveryCode}
        </Button>
      </form>
    ) : null;

  const success =
    props.phase === "success" ? (
      <p role="status" style={{ fontSize: "16px", lineHeight: 1.5 }}>
        {strings.successTitle} {strings.successBody(props.brandName)}
      </p>
    ) : null;

  const stepped = codeForm !== null || secondFactorForm !== null || success !== null;

  return (
    <main className="fpl-form" data-testid={signup ? "signup" : "signin"} style={{ maxWidth: 420 }}>
      <h1 style={{ fontSize: "28px", fontWeight: 600, lineHeight: 1.2, margin: 0 }}>{title}</h1>
      {!stepped && !inviteOnly ? <p className="fpl-note">{lead}</p> : null}
      {inviteOnly ? (
        <div className="fpl-stack" data-testid="invite-only">
          <h2 style={{ fontSize: "20px", fontWeight: 600, margin: 0 }}>{strings.invitedOnlyTitle}</h2>
          <p className="fpl-note">{strings.invitedOnlyBody}</p>
          {links.login !== undefined ? (
            <p className="fpl-note">
              {strings.haveAccount} <a href={links.login}>{strings.signInLink}</a>
            </p>
          ) : null}
        </div>
      ) : stepped ? (
        <>
          {codeForm}
          {secondFactorForm}
          {success}
          {alert !== null && props.phase !== "success" ? (
            <p role="alert" className="fpl-alert">
              {alert}
            </p>
          ) : null}
        </>
      ) : (
        mainBody
      )}
    </main>
  );
}

/** The sign-in screen: Google, the email and password form, Microsoft and "More options", with the legal line and the sibling links. */
export function SignInScreen(props: SignInScreenProps): JSX.Element {
  return AuthScreen(props);
}

/** The sign-up screen: the same kit and the same backend, framed for creating an account (legal line first, confirmation named). */
export function SignUpScreen(props: SignInScreenProps): JSX.Element {
  return AuthScreen(props, "signup");
}

