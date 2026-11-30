// @fp/ui login host client - typed calls to /api/login/*; the only file of the login kit that calls fetch
export interface LoginApiError {
  code: string;
  userMessage: string;
  retryAfterSeconds?: number;
  methods?: string[];
  botChallenge?: boolean;
  /** Why a password was refused (too_short, too_long, mismatch, breached): a field-level message, never account state. */
  reason?: string;
  status: number;
}

export type ApiResult<T> = { ok: true; value: T } | { ok: false; error: LoginApiError };

export interface MeView {
  principalId: string;
  email: string;
  audience: string;
  assurance: string[];
  authMethod: string;
  enrolOnly: boolean;
  stepUp: { active: boolean; until: string | null };
  provisioned: boolean;
}

export interface LoginConfigView {
  brandName: string;
  supportUrl: string;
  termsUrl?: string;
  privacyUrl?: string;
  signUp?: "open" | "invite_only";
  methods: { email: boolean; passkey: boolean; google: boolean; microsoft?: boolean; password?: boolean; totp?: boolean };
  passwordMinLength?: number;
  operator: boolean;
}

/** What a proof answers with: a signed-in session, or the second factor still to come (no session yet). */
export interface ProofView {
  signedIn?: true;
  returnTo: string;
  passkeyNudge?: boolean;
  secondFactorRequired?: true;
  methods?: string[];
}

export interface LinkPreviewView {
  requestedAt: string;
  country: string | null;
  browser: string;
  emailMasked: string;
  brandName: string;
  kind?: "signin" | "activate" | "reset";
}

export interface TotpStatusView {
  enrolled: boolean;
  recoveryCodesRemaining: number;
}

export interface LoginClient {
  config(): Promise<ApiResult<LoginConfigView>>;
  emailStart(email: string): Promise<ApiResult<{ resendAfterSeconds: number }>>;
  emailVerify(email: string, code: string, returnTo?: string, remember?: boolean): Promise<ApiResult<ProofView>>;
  linkPreview(token: string): Promise<ApiResult<LinkPreviewView>>;
  linkExchange(token: string, returnTo?: string, remember?: boolean): Promise<ApiResult<ProofView>>;
  passkeyOptions(): Promise<ApiResult<{ options: Record<string, unknown> }>>;
  passkeyVerify(response: unknown, returnTo?: string, remember?: boolean): Promise<ApiResult<{ returnTo: string }>>;
  passwordSignUp(input: { email: string; password: string; passwordConfirm: string }): Promise<ApiResult<{ resendAfterSeconds: number }>>;
  passwordSignIn(input: { email: string; password: string; remember?: boolean; returnTo?: string }): Promise<ApiResult<ProofView>>;
  passwordResend(email: string): Promise<ApiResult<{ resendAfterSeconds: number }>>;
  passwordForgot(email: string): Promise<ApiResult<{ resendAfterSeconds: number }>>;
  passwordReset(input: { token: string; newPassword: string; passwordConfirm: string }): Promise<ApiResult<{ reset: true }>>;
  totpVerify(input: { code?: string; recoveryCode?: string }): Promise<ApiResult<ProofView>>;
  totpStatus(): Promise<ApiResult<TotpStatusView>>;
  totpEnrolStart(): Promise<ApiResult<{ secret: string; otpauthUri: string }>>;
  totpEnrolConfirm(code: string): Promise<ApiResult<{ recoveryCodes: string[] }>>;
  totpDisable(): Promise<ApiResult<{ disabled: true }>>;
  totpRegenerate(): Promise<ApiResult<{ recoveryCodes: string[] }>>;
  me(): Promise<ApiResult<MeView>>;
  signOut(): Promise<ApiResult<{ signedOut: true }>>;
  account(): Promise<ApiResult<Record<string, unknown>>>;
  accountExport(): Promise<ApiResult<Record<string, unknown>>>;
  deleteAccount(): Promise<ApiResult<{ deleted: true }>>;
  revokeSession(sessionId: string): Promise<ApiResult<{ revoked: boolean }>>;
  revokeOthers(): Promise<ApiResult<{ revoked: number }>>;
  signOutEverywhere(): Promise<ApiResult<{ revoked: number }>>;
  stepUpEmailStart(): Promise<ApiResult<{ resendAfterSeconds: number }>>;
  stepUpEmailVerify(code: string): Promise<ApiResult<{ stepUpUntil: string }>>;
  stepUpPasskeyOptions(): Promise<ApiResult<{ options: Record<string, unknown> }>>;
  stepUpPasskeyVerify(response: unknown): Promise<ApiResult<{ stepUpUntil: string }>>;
  registerOptions(): Promise<ApiResult<{ options: Record<string, unknown> }>>;
  registerVerify(response: unknown, name?: string): Promise<ApiResult<{ passkey: Record<string, unknown> }>>;
  renamePasskey(credentialId: string, name: string): Promise<ApiResult<{ renamed: true }>>;
  revokePasskey(credentialId: string): Promise<ApiResult<{ revoked: true }>>;
  dismissNudge(): Promise<ApiResult<{ dismissals: number }>>;
  unlinkGoogle(): Promise<ApiResult<{ unlinked: true }>>;
  unlinkMicrosoft(): Promise<ApiResult<{ unlinked: true }>>;
  changeEmailStart(newEmail: string): Promise<ApiResult<{ changeId: string; resendAfterSeconds: number }>>;
  changeEmailConfirm(changeId: string, code: string): Promise<ApiResult<{ email: string }>>;
}

const UNAVAILABLE = "Sign-in is temporarily unavailable. Try again in a moment.";

function unavailable(status: number): LoginApiError {
  return { code: "login.provider_unavailable", userMessage: UNAVAILABLE, status };
}

export function createLoginClient(opts?: { base?: string; fetch?: typeof fetch }): LoginClient {
  const base = opts?.base ?? "/api/login";
  const fetchImpl = opts?.fetch ?? globalThis.fetch;

  async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<ApiResult<T>> {
    let res: Response;
    try {
      res = await fetchImpl(base + path, {
        method,
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch {
      return { ok: false, error: unavailable(503) };
    }
    let json: unknown;
    try {
      json = await res.json();
    } catch {
      return { ok: false, error: unavailable(503) };
    }
    if (res.ok) return { ok: true, value: json as T };
    const e = (typeof json === "object" && json !== null ? json : {}) as {
      error?: { code?: unknown; userMessage?: unknown };
      retryAfterSeconds?: unknown;
      methods?: unknown;
      botChallenge?: unknown;
      reason?: unknown;
    };
    const err = e.error ?? {};
    return {
      ok: false,
      error: {
        code: typeof err.code === "string" ? err.code : "login.provider_unavailable",
        userMessage: typeof err.userMessage === "string" ? err.userMessage : UNAVAILABLE,
        ...(typeof e.retryAfterSeconds === "number" ? { retryAfterSeconds: e.retryAfterSeconds } : {}),
        ...(Array.isArray(e.methods) ? { methods: e.methods.filter((m): m is string => typeof m === "string") } : {}),
        ...(e.botChallenge === true ? { botChallenge: true as const } : {}),
        ...(typeof e.reason === "string" ? { reason: e.reason } : {}),
        status: res.status,
      },
    };
  }

  /** The body of a proof submit: "Stay signed in" travels only when the screen has it (absent keeps the persistent cookie). */
  function withRemember<B extends Record<string, unknown>>(body: B, remember: boolean | undefined): B | (B & { remember: boolean }) {
    return remember === undefined ? body : { ...body, remember };
  }

  return {
    config: () => call("GET", "/config"),
    emailStart: (email) => call("POST", "/email/start", { email }),
    emailVerify: (email, code, returnTo, remember) =>
      call("POST", "/email/verify", withRemember(returnTo === undefined ? { email, code } : { email, code, returnTo }, remember)),
    linkPreview: (token) => call("POST", "/link/preview", { token }),
    linkExchange: (token, returnTo, remember) =>
      call("POST", "/link/exchange", withRemember(returnTo === undefined ? { token } : { token, returnTo }, remember)),
    passkeyOptions: () => call("POST", "/passkey/options", {}),
    passkeyVerify: (response, returnTo, remember) =>
      call("POST", "/passkey/verify", withRemember(returnTo === undefined ? { response } : { response, returnTo }, remember)),
    passwordSignUp: (input) => call("POST", "/password/signup", input),
    passwordSignIn: (input) =>
      call("POST", "/password/signin", {
        email: input.email,
        password: input.password,
        ...(input.remember === undefined ? {} : { remember: input.remember }),
        ...(input.returnTo === undefined ? {} : { returnTo: input.returnTo }),
      }),
    passwordResend: (email) => call("POST", "/password/resend", { email }),
    passwordForgot: (email) => call("POST", "/password/forgot", { email }),
    passwordReset: (input) => call("POST", "/password/reset", input),
    totpVerify: (input) => call("POST", "/totp/verify", input),
    totpStatus: () => call("GET", "/totp/status"),
    totpEnrolStart: () => call("POST", "/totp/enrol/start", {}),
    totpEnrolConfirm: (code) => call("POST", "/totp/enrol/confirm", { code }),
    totpDisable: () => call("POST", "/totp/disable", {}),
    totpRegenerate: () => call("POST", "/totp/recovery/regenerate", {}),
    me: () => call("GET", "/me"),
    signOut: () => call("POST", "/signout", {}),
    account: () => call("GET", "/account"),
    accountExport: () => call("GET", "/account/export"),
    deleteAccount: () => call("POST", "/account/delete", {}),
    revokeSession: (sessionId) => call("POST", "/sessions/revoke", { sessionId }),
    revokeOthers: () => call("POST", "/sessions/revoke-others", {}),
    signOutEverywhere: () => call("POST", "/sessions/sign-out-everywhere", {}),
    stepUpEmailStart: () => call("POST", "/stepup/email/start", {}),
    stepUpEmailVerify: (code) => call("POST", "/stepup/email/verify", { code }),
    stepUpPasskeyOptions: () => call("POST", "/stepup/passkey/options", {}),
    stepUpPasskeyVerify: (response) => call("POST", "/stepup/passkey/verify", { response }),
    registerOptions: () => call("POST", "/passkeys/register/options", {}),
    registerVerify: (response, name) =>
      call("POST", "/passkeys/register/verify", name === undefined ? { response } : { response, name }),
    renamePasskey: (credentialId, name) => call("POST", "/passkeys/rename", { credentialId, name }),
    revokePasskey: (credentialId) => call("POST", "/passkeys/revoke", { credentialId }),
    dismissNudge: () => call("POST", "/passkeys/dismiss-nudge", {}),
    unlinkGoogle: () => call("POST", "/google/unlink", {}),
    unlinkMicrosoft: () => call("POST", "/microsoft/unlink", {}),
    changeEmailStart: (newEmail) => call("POST", "/email/change/start", { newEmail }),
    changeEmailConfirm: (changeId, code) => call("POST", "/email/change/confirm", { changeId, code }),
  };
}
