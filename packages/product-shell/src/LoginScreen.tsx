// The sign-in page of a sold product: the login module's host (Google, email and password, Microsoft, email code, "More options"
// with passkeys, the legal line, Stay signed in). Binds DP-WEB-SHELL section 3 (LoginScreen) to @fp/ui/login/host.
"use client";
import * as React from "react";
import { LoginHost, DEFAULT_AUTH_LINKS } from "@fp/ui/login/host";
import type { AuthLinks } from "@fp/ui/login";

export interface LoginScreenProps {
  brandName?: string;
  lang?: "en" | "es";
  returnTo?: string;
  /** The sibling screens of this product (default: /signup, /forgot, /activate); every target must exist on the surface. */
  links?: AuthLinks;
}

export function LoginScreen(props: LoginScreenProps): React.JSX.Element {
  return (
    <LoginHost
      lang={props.lang ?? "en"}
      base="/v1/login"
      mode="login"
      links={props.links ?? DEFAULT_AUTH_LINKS}
      {...(props.returnTo === undefined ? {} : { returnTo: props.returnTo })}
      {...(props.brandName === undefined ? {} : { brandName: props.brandName })}
    />
  );
}
