// The session guard: the app tree for a signed-in person, /login for anyone else.
// Binds DP-WEB-SHELL section 3 (RequireSession).
"use client";
import * as React from "react";
import { httpAuth } from "./auth.js";
import type { AuthPort } from "./auth.js";

export function RequireSession(props: { auth?: AuthPort; children: React.ReactNode }): React.JSX.Element | null {
  const { children } = props;
  const auth = React.useMemo(() => props.auth ?? httpAuth(), [props.auth]);
  const [allowed, setAllowed] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    void auth.getSession().then(
      (session) => {
        if (!live) return;
        if (session === null) window.location.assign("/login");
        else setAllowed(true);
      },
      () => {
        if (live) window.location.assign("/login");
      },
    );
    return () => {
      live = false;
    };
  }, [auth]);
  if (!allowed) return null;
  return <>{children}</>;
}
