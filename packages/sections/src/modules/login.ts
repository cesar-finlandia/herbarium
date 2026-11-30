// Login module stub (DPS-MODULES WU-4, blueprint D-2). Declared, never wired:
// guest-phase products render nothing and register no login routes.
//
// Future plan items (do NOT start them here):
// (1) `@fp/auth-ui` pages (sign-in, confirm email, 2-step);
// (2) provider adapters for Google and e-mail via `IdentityProviderAdapter`
//     (packages/identity/src/provider.ts);
// (3) signed sessions replacing the local driver tokens — the local driver
//     mints unsigned tokens that must never back a production login;
// (4) account-phase deploy target (Workers);
// (5) Studio phase switch (guest → accounts).
export interface LoginModule {
  readonly id: "login";
  /** Declared methods only — none is implemented while status is 'stub'. */
  methods: ReadonlyArray<"google" | "email-link" | "email-password">;
  /** Declared second-factor mode — always 'off' while status is 'stub'. */
  twoStep: "off" | "totp" | "email-code";
  status: "stub";
}

export const LOGIN_MODULE_STUB: LoginModule = {
  id: "login",
  methods: [],
  twoStep: "off",
  status: "stub",
};

/** Guest phase renders nothing. */
export function renderLoginEntry(): null {
  return null;
}
