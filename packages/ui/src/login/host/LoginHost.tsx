"use client";
import * as React from "react";
import { SignInScreen, SignUpScreen } from "../SignInScreen.js";
import { PasskeyOffer } from "../PasskeyOffer.js";
import { LOGIN_STRINGS_EN } from "../strings.js";
import { LOGIN_STRINGS_ES } from "../strings.es.js";
import type { LoginStrings } from "../strings.js";
import { passkeysSupported, runRegistration } from "../passkey.js";
import type { AuthLinks, AuthMode, FieldError } from "../types.js";
import { createLoginClient, type LoginApiError, type LoginConfigView, type ProofView } from "./client.js";
import { reduceFlow, initialFlow } from "./flow.js";

export interface HostBaseProps {
  lang: "en" | "es";
  base?: string;
  fetchImpl?: typeof fetch;
  navigate?: (url: string) => void;
  /** Start with "Stay signed in" checked, for an app on the person's own phone (the person can still uncheck it). Absent: unchecked, as before. */
  defaultRemember?: boolean;
}

/** Where the sibling screens live by default; a product with other paths passes `links`. */
export const DEFAULT_AUTH_LINKS: Required<AuthLinks> = {
  login: "/login",
  signup: "/signup",
  forgot: "/forgot",
  activate: "/activate",
};

function messageFor(strings: LoginStrings, e: LoginApiError): string {
  return strings.errors[e.code] ?? e.userMessage;
}

/** The field a password refusal belongs to, with the sentence for it in the language of the screen. */
export function passwordFieldError(strings: LoginStrings, minLength: number, reason: string | undefined): FieldError | undefined {
  if (reason === "too_short") return { field: "password", message: strings.passwordTooShort(minLength) };
  if (reason === "too_long") return { field: "password", message: strings.passwordTooLong };
  if (reason === "mismatch") return { field: "passwordConfirm", message: strings.passwordMismatch };
  if (reason === "breached") return { field: "password", message: strings.passwordBreached };
  return undefined;
}

export interface LoginHostProps extends HostBaseProps {
  returnTo?: string;
  brandName?: string;
  /** login (default) or signup: the same backend, framed differently. */
  mode?: AuthMode;
  /** The sibling screens this product has; pass DEFAULT_AUTH_LINKS when it has all of them. */
  links?: AuthLinks;
}

function searchParams(): URLSearchParams {
  if (typeof window === "undefined") return new URLSearchParams();
  return new URLSearchParams(window.location.search);
}

export function LoginHost(props: LoginHostProps): JSX.Element {
  const strings = props.lang === "es" ? LOGIN_STRINGS_ES : LOGIN_STRINGS_EN;
  const mode: AuthMode = props.mode ?? "login";
  const signup = mode === "signup";
  // A link is shown only when the product says its target exists: a surface without a sign-up page passes no sign-up link (R8).
  const links: AuthLinks = props.links ?? {};
  const navigate = props.navigate ?? ((url: string) => window.location.assign(url));
  const client = React.useMemo(
    () => createLoginClient({ ...(props.base !== undefined ? { base: props.base } : {}), ...(props.fetchImpl !== undefined ? { fetch: props.fetchImpl } : {}) }),
    [props.base, props.fetchImpl],
  );
  const [state, dispatch] = React.useReducer(reduceFlow, initialFlow);
  const [config, setConfig] = React.useState<LoginConfigView | null>(null);
  const [configFailed, setConfigFailed] = React.useState(false);
  const [nudgeReturnTo, setNudgeReturnTo] = React.useState<string | null>(null);
  const [remember, setRemember] = React.useState(props.defaultRemember === true);
  // The default can arrive after the first render (the app is detected on the client): apply it once when it turns true.
  React.useEffect(() => {
    if (props.defaultRemember === true) setRemember(true);
  }, [props.defaultRemember]);

  React.useEffect(() => {
    let live = true;
    client
      .config()
      .then((r) => {
        if (!live) return;
        if (r.ok) setConfig(r.value);
        else setConfigFailed(true);
      })
      .catch(() => {
        if (live) setConfigFailed(true);
      });
    return () => {
      live = false;
    };
  }, [client]);

  // A provider round trip comes back to this page with the reason in the query: a failure to explain, or a second factor to ask for.
  React.useEffect(() => {
    const q = searchParams();
    const providerName = q.get("provider") === "microsoft" ? "Microsoft" : q.get("provider") === "google" ? "Google" : null;
    const loginError = q.get("login_error");
    if (loginError !== null) {
      const code = "login." + loginError;
      const text =
        loginError === "oidc_failed" && providerName !== null
          ? providerName === "Microsoft"
            ? strings.oidcMicrosoftFailed
            : strings.oidcFailed(providerName)
          : (strings.errors[code] ?? strings.oidcFailed(providerName ?? "Google"));
      dispatch({ type: "failed", code, userMessage: text });
    } else if (q.get("second_factor") === "1") {
      dispatch({ type: "secondFactorRequired" });
    }
  }, []);

  const resendActive = state.resendInSeconds > 0;
  React.useEffect(() => {
    if (!resendActive) return;
    const t = setInterval(() => dispatch({ type: "tick" }), 1000);
    return () => clearInterval(t);
  }, [resendActive]);

  const minLength = config?.passwordMinLength ?? 8;

  const fail = (e: LoginApiError, context?: "signin" | "signup"): void => {
    let text = messageFor(strings, e);
    let fieldError: FieldError | undefined;
    if (e.code === "login.password_rejected") {
      fieldError = context === "signin" ? undefined : passwordFieldError(strings, minLength, e.reason);
      if (context === "signin" && e.reason === "breached") text = strings.passwordSignInBreached;
    }
    dispatch({
      type: "failed",
      code: e.code,
      userMessage: text,
      ...(e.retryAfterSeconds !== undefined ? { retryAfterSeconds: e.retryAfterSeconds } : {}),
      ...(fieldError !== undefined ? { fieldError } : {}),
    });
  };

  /** What happens after a proof was accepted: a session (go on, maybe with the passkey offer) or the second factor. */
  const proofDone = (v: ProofView): void => {
    if (v.secondFactorRequired === true) {
      dispatch({ type: "secondFactorRequired" });
      return;
    }
    dispatch({ type: "verified" });
    if (v.passkeyNudge === true) setNudgeReturnTo(v.returnTo);
    else navigate(v.returnTo);
  };

  const onSubmitEmail = (email: string): void => {
    dispatch({ type: "submitEmail", email, kind: "signin" });
    client.emailStart(email).then((r) => {
      if (r.ok) dispatch({ type: "emailAccepted", resendAfterSeconds: r.value.resendAfterSeconds });
      else fail(r.error);
    });
  };

  const onSubmitPassword = (input: { email: string; password: string; passwordConfirm: string }): void => {
    if (signup) {
      if ([...input.password].length < minLength) {
        dispatch({ type: "failed", code: "login.password_rejected", userMessage: strings.passwordTooShort(minLength), fieldError: { field: "password", message: strings.passwordTooShort(minLength) } });
        return;
      }
      if (input.password !== input.passwordConfirm) {
        dispatch({ type: "failed", code: "login.password_rejected", userMessage: strings.passwordMismatch, fieldError: { field: "passwordConfirm", message: strings.passwordMismatch } });
        return;
      }
      dispatch({ type: "submitPassword", email: input.email, kind: "signup" });
      client.passwordSignUp({ email: input.email, password: input.password, passwordConfirm: input.passwordConfirm }).then((r) => {
        if (r.ok) dispatch({ type: "emailAccepted", resendAfterSeconds: r.value.resendAfterSeconds });
        else fail(r.error, "signup");
      });
      return;
    }
    dispatch({ type: "submitPassword", email: input.email, kind: "signin" });
    client
      .passwordSignIn({ email: input.email, password: input.password, remember, ...(props.returnTo === undefined ? {} : { returnTo: props.returnTo }) })
      .then((r) => {
        if (r.ok) proofDone(r.value);
        else fail(r.error, "signin");
      });
  };

  const onSubmitCode = (raw: string): void => {
    const code = raw.replace(/[\s-]/g, "");
    dispatch({ type: "submitCode" });
    client.emailVerify(state.email, code, props.returnTo, remember).then((r) => {
      if (r.ok) proofDone(r.value);
      else fail(r.error);
    });
  };

  const onSubmitSecondFactor = (input: { code?: string; recoveryCode?: string }): void => {
    dispatch({ type: "submitSecondFactor" });
    client.totpVerify(input).then((r) => {
      if (r.ok) proofDone(r.value);
      else fail(r.error);
    });
  };

  const onResend = (): void => {
    dispatch({ type: "resend" });
    const again = state.codeKind === "signup" ? client.passwordResend(state.email) : client.emailStart(state.email);
    again.then((r) => {
      if (r.ok) dispatch({ type: "emailAccepted", resendAfterSeconds: r.value.resendAfterSeconds });
      else fail(r.error);
    });
  };

  const onResendConfirmation = (): void => {
    client.passwordResend(state.email).then((r) => {
      if (r.ok) dispatch({ type: "confirmationResent" });
      else fail(r.error);
    });
  };

  const providerStart = (provider: "google" | "microsoft"): void => {
    const base = props.base ?? "/api/login";
    const query: string[] = [];
    if (props.returnTo !== undefined) query.push("returnTo=" + encodeURIComponent(props.returnTo));
    if (!remember) query.push("remember=0");
    navigate(base + "/" + provider + "/start" + (query.length === 0 ? "" : "?" + query.join("&")));
  };

  const ceremony =
    !signup && passkeysSupported() && (config?.methods.passkey ?? false)
      ? {
          getOptions: async (): Promise<Record<string, unknown>> => {
            const r = await client.passkeyOptions();
            if (!r.ok) throw new Error(messageFor(strings, r.error));
            return r.value.options;
          },
          submit: async (resp: unknown): Promise<void> => {
            const r = await client.passkeyVerify(resp, props.returnTo, remember);
            if (!r.ok) throw new Error(messageFor(strings, r.error));
            navigate(r.value.returnTo);
          },
        }
      : null;

  if (nudgeReturnTo !== null) {
    const registerCeremony = {
      getOptions: async (): Promise<Record<string, unknown>> => {
        const r = await client.registerOptions();
        if (!r.ok) throw new Error(messageFor(strings, r.error));
        return r.value.options;
      },
      submit: async (resp: unknown): Promise<void> => {
        const r = await client.registerVerify(resp);
        if (!r.ok) throw new Error(messageFor(strings, r.error));
      },
    };
    const done = (): void => {
      setNudgeReturnTo(null);
      navigate(nudgeReturnTo);
    };
    return (
      <PasskeyOffer
        busy={false}
        strings={strings}
        onEnrol={() => {
          runRegistration(registerCeremony).then(done, done);
        }}
        onDismiss={() => {
          client.dismissNudge().then(done, done);
        }}
      />
    );
  }

  const Screen = signup ? SignUpScreen : SignInScreen;
  const methods = config?.methods ?? { email: true, passkey: false, google: false };
  return (
    <Screen
      brandName={config?.brandName ?? props.brandName ?? ""}
      supportUrl={config?.supportUrl ?? ""}
      methods={methods}
      phase={configFailed && state.phase === "idle" ? "provider_outage" : state.phase}
      email={state.email}
      errorMessage={state.errorMessage}
      retryAfterSeconds={state.retryAfterSeconds}
      resendInSeconds={state.resendInSeconds}
      onSubmitEmail={onSubmitEmail}
      onSubmitCode={onSubmitCode}
      onResend={onResend}
      onChangeEmail={() => dispatch({ type: "changeEmail" })}
      onGoogle={() => providerStart("google")}
      onMicrosoft={() => providerStart("microsoft")}
      passkey={ceremony}
      onPasskeyFailed={(m) => dispatch({ type: "failed", code: "login.passkey_rejected", userMessage: m })}
      strings={strings}
      mode={mode}
      signUpPolicy={config?.signUp ?? "open"}
      termsUrl={config?.termsUrl ?? ""}
      privacyUrl={config?.privacyUrl ?? ""}
      links={links}
      remember={remember}
      onRememberChange={setRemember}
      onSubmitPassword={onSubmitPassword}
      onSubmitSecondFactor={onSubmitSecondFactor}
      onResendConfirmation={onResendConfirmation}
      fieldError={state.fieldError}
      passwordMinLength={minLength}
      codeKind={state.codeKind}
      confirmationResent={state.confirmationResent}
    />
  );
}
