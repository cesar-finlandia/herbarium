// The product header: brand, nav, sign-in links, and the theme switch last.
// Binds DP-WEB-SHELL section 3 (ShellHeader) and section 5.3 (visual identity).
import * as React from "react";
import { ModeToggle } from "@fp/ui/craft";

export interface ShellHeaderProps {
  brandName: string;
  logoSrc: string;
  nav: { label: string; href: string }[];
  signedIn: boolean;
  onSignOut?: () => void;
  themeStorageKey: string;
  /** Where "Sign up" goes; the product's sign-up page. */
  signUpHref?: string;
}

export function ShellHeader(props: ShellHeaderProps): React.JSX.Element {
  const { brandName, logoSrc, nav, signedIn, onSignOut, themeStorageKey } = props;
  const signUpHref = props.signUpHref ?? "/signup";
  // C-049 follow-up, run contradiction C-054: the row compresses instead of spilling
  // at 390 px. The nav absorbs the shrink (links ellipsize, so they never cross the
  // viewport edge) while the logo and the action group keep their size, so the toggle
  // stays top-right with its TOG-01 geometry. Style objects only.
  return (
    <header className="tk-site-header" style={{ display: "flex", alignItems: "center", gap: 16 }}>
      <a href="/" aria-label={brandName} style={{ display: "inline-flex", alignItems: "center", flexShrink: 0 }}>
        <img src={logoSrc} alt={brandName} width={24} height={24} />
      </a>
      <nav aria-label={brandName} className="tk-site-header-nav" style={{ display: "flex", gap: 12, flex: "1 1 auto", minWidth: 0, overflow: "hidden" }}>
        {nav.map((item) => (
          <a
            key={item.href}
            href={item.href}
            style={{ flex: "0 1 auto", minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
          >
            {item.label}
          </a>
        ))}
      </nav>
      <div
        className="tk-site-header-actions"
        style={{ marginInlineStart: "auto", display: "flex", alignItems: "center", gap: 12, flexShrink: 0, minWidth: 0 }}
      >
        {signedIn ? (
          <>
            <a href="/dashboard">Dashboard</a>
            <button type="button" onClick={onSignOut}>
              Log out
            </button>
          </>
        ) : (
          <>
            <a href="/login">Log in</a>
            <button
              type="button"
              className="tk-button"
              onClick={() => { window.location.assign(signUpHref); }}
            >
              Sign up
            </button>
          </>
        )}
        <ModeToggle storageKey={themeStorageKey} />
      </div>
    </header>
  );
}
