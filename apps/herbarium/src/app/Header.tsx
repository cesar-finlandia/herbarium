"use client";
import * as React from "react";
import { usePathname } from "next/navigation";
import { ShellHeader, httpAuth } from "@fp/product-shell";
import "@fp/ui/craft/craft.css";
import { NAV } from "../studio/nav.generated";

// Client wrapper: the shell header with the server's answer to "who is signed in" and this product's theme key.
// The marketing header is not drawn on /dashboard routes: the app shell there carries
// the product navigation, the theme toggle and the sign-out (DP-UI-DASHBOARD WU-DASH-09,
// ruling C-025). Public pages keep the header unchanged.
export function Header(props: { brandName: string }): React.JSX.Element | null {
  const pathname = usePathname();
  const onDashboard = pathname === "/dashboard" || pathname.startsWith("/dashboard/");
  const auth = React.useMemo(() => httpAuth(), []);
  const [signedIn, setSignedIn] = React.useState(false);
  React.useEffect(() => {
    if (onDashboard) return;
    void auth.getSession().then((session) => setSignedIn(session !== null), () => setSignedIn(false));
  }, [auth, onDashboard]);
  if (onDashboard) return null;
  // Public marketing page: no app shell, so declare the page bare (DP-LANDING ruling C-006).
  // The kit stylesheet sizes the shell header's theme toggle to the craft minimum.
  // Public chrome uses the brand primary (the colour of every landing call to action) as the
  // kit accent (the dashboard keeps the AppShell layering: this override is only mounted
  // on public pages, never on /dashboard).
  return (
    <>
      {pathname === "/" ? <span data-bare-page="" hidden /> : null}
      <style>{":root{--k-accent:var(--primary)}"}</style>
      <ShellHeader
          brandName={props.brandName}
        logoSrc="/brand/logo-mark.svg"
        nav={NAV}
        signedIn={signedIn}
        onSignOut={() => {
          void auth.signOut().then(() => {
            setSignedIn(false);
            window.location.assign("/");
          });
        }}
        themeStorageKey="herbarium.theme"
      />
    </>
  );
}
