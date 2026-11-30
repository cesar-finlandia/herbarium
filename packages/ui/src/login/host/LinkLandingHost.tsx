"use client";
import * as React from "react";
import { LinkLanding } from "../LinkLanding.js";
import { LOGIN_STRINGS_EN } from "../strings.js";
import { LOGIN_STRINGS_ES } from "../strings.es.js";
import type { AuthLinks } from "../types.js";
import { createLoginClient } from "./client.js";
import { DEFAULT_AUTH_LINKS, type HostBaseProps } from "./LoginHost.js";

/** Reads the token from the address fragment (never sent to a server by a GET), previews it, and exchanges it only on a click. */
export function LinkLandingHost(props: HostBaseProps & { hash?: string; returnTo?: string; links?: AuthLinks }): JSX.Element {
  const strings = props.lang === "es" ? LOGIN_STRINGS_ES : LOGIN_STRINGS_EN;
  const links = { ...DEFAULT_AUTH_LINKS, ...(props.links ?? {}) };
  const navigate = props.navigate ?? ((url: string) => window.location.assign(url));
  const client = React.useMemo(
    () => createLoginClient({ ...(props.base !== undefined ? { base: props.base } : {}), ...(props.fetchImpl !== undefined ? { fetch: props.fetchImpl } : {}) }),
    [props.base, props.fetchImpl],
  );
  const [phase, setPhase] = React.useState<"loading" | "ready" | "exchanging" | "invalid" | "success">("loading");
  const [preview, setPreview] = React.useState<{
    requestedAt: Date;
    country: string | null;
    browser: string;
    emailMasked: string;
  } | null>(null);
  const [brandName, setBrandName] = React.useState("");
  const [kind, setKind] = React.useState<"signin" | "activate">("signin");
  const [remember, setRemember] = React.useState(props.defaultRemember === true);
  // The default can arrive after the first render (the app is detected on the client): apply it once when it turns true.
  React.useEffect(() => {
    if (props.defaultRemember === true) setRemember(true);
  }, [props.defaultRemember]);
  const [invalidMessage, setInvalidMessage] = React.useState<string | null>(null);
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
    if (typeof window !== "undefined" && window.history?.replaceState !== undefined) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
    if (token === null) {
      setPhase("invalid");
      return;
    }
    tokenRef.current = token;
    let live = true;
    client.linkPreview(token).then((r) => {
      if (!live) return;
      // A password-reset link belongs to the reset page; here it is simply not a sign-in link.
      if (!r.ok || r.value.kind === "reset") {
        setPhase("invalid");
        return;
      }
      setPreview({
        requestedAt: new Date(r.value.requestedAt),
        country: r.value.country,
        browser: r.value.browser,
        emailMasked: r.value.emailMasked,
      });
      setBrandName(r.value.brandName);
      setKind(r.value.kind === "activate" ? "activate" : "signin");
      setPhase("ready");
    });
    return () => {
      live = false;
    };
  }, [client, props.hash]);

  const onContinue = (): void => {
    const token = tokenRef.current;
    if (token === null) {
      setPhase("invalid");
      return;
    }
    setPhase("exchanging");
    client.linkExchange(token, props.returnTo, remember).then((r) => {
      if (!r.ok) {
        if (r.error.code === "login.already_activated") {
          navigate(links.activate + "?state=activated");
          return;
        }
        setInvalidMessage(strings.errors[r.error.code] ?? (r.error.code === "login.missing_flow_binding" ? r.error.userMessage : null));
        setPhase("invalid");
        return;
      }
      if (r.value.secondFactorRequired === true) {
        navigate(links.login + "?second_factor=1");
        return;
      }
      setPhase("success");
      navigate(r.value.returnTo);
    });
  };

  return (
    <LinkLanding
      brandName={brandName}
      phase={phase}
      preview={preview}
      signInHref={props.links?.login ?? "/signin"}
      onContinue={onContinue}
      kind={kind}
      invalidMessage={invalidMessage}
      remember={remember}
      onRememberChange={setRemember}
      strings={strings}
    />
  );
}
