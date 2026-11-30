// The sign-up page of a sold product: the same login module and the same backend as LoginScreen, framed for creating an account.
// Terms and Privacy come first, the account is created when the email address is confirmed, and an invite-only surface shows an
// honest invitation notice instead of a form (the surface policy arrives with the configuration).
"use client";
import * as React from "react";
import { LoginHost, DEFAULT_AUTH_LINKS } from "@fp/ui/login/host";
import type { AuthLinks } from "@fp/ui/login";

export interface SignupScreenProps {
  brandName?: string;
  lang?: "en" | "es";
  returnTo?: string;
  links?: AuthLinks;
}

export function SignupScreen(props: SignupScreenProps): React.JSX.Element {
  return (
    <LoginHost
      lang={props.lang ?? "en"}
      base="/v1/login"
      mode="signup"
      links={props.links ?? DEFAULT_AUTH_LINKS}
      {...(props.returnTo === undefined ? {} : { returnTo: props.returnTo })}
      {...(props.brandName === undefined ? {} : { brandName: props.brandName })}
    />
  );
}
