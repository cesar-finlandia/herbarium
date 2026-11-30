"use client";
// Hosts of the confirmation, forgot-password and reset-password screens: the screens plus the calls to /api/login/password/*.
import * as React from "react";
import { ActivateScreen, ForgotScreen, ResetScreen } from "../RecoveryScreens.js";
import { LOGIN_STRINGS_EN } from "../strings.js";
import { LOGIN_STRINGS_ES } from "../strings.es.js";
import type { AuthLinks, FieldError } from "../types.js";
import { createLoginClient, type LoginApiError } from "./client.js";
import { DEFAULT_AUTH_LINKS, passwordFieldError, type HostBaseProps } from "./LoginHost.js";

type MailPhase = "idle" | "sending" | "sent" | "rate_limited" | "provider_outage";

function useHost(props: HostBaseProps) {
  const strings = props.lang === "es" ? LOGIN_STRINGS_ES : LOGIN_STRINGS_EN;
  const client = React.useMemo(
    () => createLoginClient({ ...(props.base !== undefined ? { base: props.base } : {}), ...(props.fetchImpl !== undefined ? { fetch: props.fetchImpl } : {}) }),
    [props.base, props.fetchImpl],
  );
  return { strings, client };
}

function useCountdown(seconds: number, tick: () => void): void {
  const active = seconds > 0;
  React.useEffect(() => {
    if (!active) return;
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [active, tick]);
}

interface MailState {
  phase: MailPhase | "activated";
  email: string;
  errorMessage: string | null;
  retryAfterSeconds: number | null;
  resendInSeconds: number;
}

function mailStateFor(e: LoginApiError, message: string, s: MailState): MailState {
  if (e.code === "login.rate_limited") {
    return { ...s, phase: s.phase === "sending" && s.resendInSeconds > 0 ? "sent" : "rate_limited", errorMessage: null, retryAfterSeconds: e.retryAfterSeconds ?? null };
  }
  if (e.code === "login.provider_unavailable" || e.code === "login.not_wired") {
    return { ...s, phase: "provider_outage", errorMessage: null, retryAfterSeconds: null };
  }
  return { ...s, phase: "idle", errorMessage: message, retryAfterSeconds: null };
}

function useMailFlow(
  props: HostBaseProps,
  initialPhase: MailState["phase"],
  send: (email: string) => ReturnType<ReturnType<typeof createLoginClient>["passwordResend"]>,
) {
  const { strings } = useHost(props);
  const [state, setState] = React.useState<MailState>({
    phase: initialPhase,
    email: "",
    errorMessage: null,
    retryAfterSeconds: null,
    resendInSeconds: 0,
  });
  useCountdown(state.resendInSeconds, React.useCallback(() => setState((s) => ({ ...s, resendInSeconds: Math.max(0, s.resendInSeconds - 1) })), []));
  const run = (email: string): void => {
    setState((s) => ({ ...s, phase: "sending", email, errorMessage: null, retryAfterSeconds: null }));
    send(email).then((r) => {
      if (r.ok) setState((s) => ({ ...s, phase: "sent", errorMessage: null, resendInSeconds: r.value.resendAfterSeconds }));
      else setState((s) => mailStateFor(r.error, strings.errors[r.error.code] ?? r.error.userMessage, s));
    });
  };
  return { state, setState, run };
}

export function ActivateHost(props: HostBaseProps & { links?: AuthLinks; initialEmail?: string; initialActivated?: boolean }): JSX.Element {
  const links = { ...DEFAULT_AUTH_LINKS, ...(props.links ?? {}) };
  const { strings, client } = useHost(props);
  const fromQuery = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const activated = props.initialActivated ?? fromQuery.get("state") === "activated";
  const { state, setState, run } = useMailFlow(props, activated ? "activated" : "idle", (email) => client.passwordResend(email));
  React.useEffect(() => {
    const email = props.initialEmail ?? fromQuery.get("email") ?? "";
    if (email !== "") setState((s) => ({ ...s, email }));
  }, []);
  return (
    <ActivateScreen
      brandName=""
      phase={state.phase}
      email={state.email}
      errorMessage={state.errorMessage}
      retryAfterSeconds={state.retryAfterSeconds}
      resendInSeconds={state.resendInSeconds}
      links={links}
      onSubmit={run}
      onResend={() => run(state.email)}
      onChangeEmail={() => setState((s) => ({ ...s, phase: "idle", resendInSeconds: 0, errorMessage: null }))}
      strings={strings}
    />
  );
}

export function ForgotHost(props: HostBaseProps & { links?: AuthLinks; initialEmail?: string }): JSX.Element {
  const links = { ...DEFAULT_AUTH_LINKS, ...(props.links ?? {}) };
  const { strings, client } = useHost(props);
  const { state, setState, run } = useMailFlow(props, "idle", (email) => client.passwordForgot(email));
  React.useEffect(() => {
    if (props.initialEmail !== undefined && props.initialEmail !== "") setState((s) => ({ ...s, email: props.initialEmail as string }));
  }, []);
  return (
    <ForgotScreen
      brandName=""
      phase={state.phase === "activated" ? "idle" : state.phase}
      email={state.email}
      errorMessage={state.errorMessage}
      retryAfterSeconds={state.retryAfterSeconds}
      resendInSeconds={state.resendInSeconds}
      links={links}
      onSubmit={run}
      onResend={() => run(state.email)}
      onChangeEmail={() => setState((s) => ({ ...s, phase: "idle", resendInSeconds: 0, errorMessage: null }))}
      strings={strings}
    />
  );
}

export function ResetHost(props: HostBaseProps & { links?: AuthLinks; hash?: string }): JSX.Element {
  const links = { ...DEFAULT_AUTH_LINKS, ...(props.links ?? {}) };
  const { strings, client } = useHost(props);
  const [phase, setPhase] = React.useState<"checking" | "idle" | "saving" | "done" | "token_invalid" | "rate_limited" | "provider_outage">("checking");
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [fieldError, setFieldError] = React.useState<FieldError | null>(null);
  const [minLength, setMinLength] = React.useState(8);
  const tokenRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    // An effect can run twice (React strict mode, remounts) and the first run clears the fragment, so the token is kept in the ref.
    let token: string | null = tokenRef.current;
    if (token === null) {
      const hash = props.hash ?? (typeof window !== "undefined" ? window.location.hash : "");
      const m = /^#t=([^&]*)/.exec(hash);
      if (m && m[1] !== undefined && m[1] !== "") {
        try {
          token = decodeURIComponent(m[1]);
        } catch {
          token = m[1];
        }
      }
    }
    // The token leaves the address bar at once: it was only ever in the fragment, so no server has seen it.
    if (typeof window !== "undefined" && window.history?.replaceState !== undefined) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
    if (token === null) {
      setPhase("token_invalid");
      return;
    }
    tokenRef.current = token;
    let live = true;
    client.config().then((c) => {
      if (live && c.ok && c.value.passwordMinLength !== undefined) setMinLength(c.value.passwordMinLength);
    });
    client.linkPreview(token).then((r) => {
      if (!live) return;
      if (!r.ok) setPhase(r.error.code === "login.provider_unavailable" ? "provider_outage" : "token_invalid");
      else setPhase(r.value.kind === "reset" ? "idle" : "token_invalid");
    });
    return () => {
      live = false;
    };
  }, [client, props.hash]);

  const onSubmit = (input: { newPassword: string; passwordConfirm: string }): void => {
    const token = tokenRef.current;
    if (token === null) {
      setPhase("token_invalid");
      return;
    }
    setPhase("saving");
    setErrorMessage(null);
    setFieldError(null);
    client.passwordReset({ token, newPassword: input.newPassword, passwordConfirm: input.passwordConfirm }).then((r) => {
      if (r.ok) {
        setPhase("done");
        return;
      }
      const e = r.error;
      if (e.code === "login.invalid_proof") setPhase("token_invalid");
      else if (e.code === "login.password_rejected") {
        setFieldError(passwordFieldError(strings, minLength, e.reason) ?? null);
        setPhase("idle");
      } else if (e.code === "login.rate_limited") setPhase("rate_limited");
      else if (e.code === "login.provider_unavailable") setPhase("provider_outage");
      else {
        setErrorMessage(strings.errors[e.code] ?? e.userMessage);
        setPhase("idle");
      }
    });
  };

  return (
    <ResetScreen
      brandName=""
      phase={phase}
      errorMessage={errorMessage}
      fieldError={fieldError}
      passwordMinLength={minLength}
      links={links}
      onSubmit={onSubmit}
      strings={strings}
    />
  );
}
