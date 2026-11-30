// The pages that finish the password lifecycle: forgot, reset (the mailed link lands here) and the confirmation resend.
// Each one links its siblings, so no screen ends without a way on (R8).
"use client";
import * as React from "react";
import { ActivateHost, DEFAULT_AUTH_LINKS, ForgotHost, ResetHost } from "@fp/ui/login/host";
import type { AuthLinks } from "@fp/ui/login";

export interface RecoveryScreenProps {
  lang?: "en" | "es";
  links?: AuthLinks;
}

export function ForgotPasswordScreen(props: RecoveryScreenProps): React.JSX.Element {
  return <ForgotHost lang={props.lang ?? "en"} base="/v1/login" links={props.links ?? DEFAULT_AUTH_LINKS} />;
}

export function ResetPasswordScreen(props: RecoveryScreenProps): React.JSX.Element {
  return <ResetHost lang={props.lang ?? "en"} base="/v1/login" links={props.links ?? DEFAULT_AUTH_LINKS} />;
}

export function ConfirmEmailScreen(props: RecoveryScreenProps): React.JSX.Element {
  return <ActivateHost lang={props.lang ?? "en"} base="/v1/login" links={props.links ?? DEFAULT_AUTH_LINKS} />;
}
