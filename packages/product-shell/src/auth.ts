// The sign-in of a sold product is the login module's (email code or link, passkeys, Google);
// this module only asks who is signed in and signs out. The server is the only authority
// on who is signed in: the session lives in its HttpOnly cookie, never here.
// Binds DP-WEB-SHELL section 3 (auth) and section 5.1 (the real session).
export interface Session {
  principalId: string;
  email: string;
  displayName: string;
}

/** A refusal from the account service. `code` is the service's own code, `message` is safe to show. */
export class AuthError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = "AuthError";
    this.code = code;
    this.status = status;
  }
}

export interface AuthPort {
  /** Asks the server who is signed in; null when nobody is. */
  getSession(): Promise<Session | null>;
  /** Ends this session on the server and clears the cookie. */
  signOut(): Promise<void>;
}

export interface HttpAuthOptions {
  /** Where the account routes live; same origin by default, so the cookie is first-party. */
  base?: string;
  /** Where the login module lives; same origin by default. */
  loginBase?: string;
  fetch?: typeof fetch;
}

/** The default base of the login module's routes. */
export const LOGIN_BASE = "/v1/login";

function originOf(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

interface PrincipalBody {
  principalId?: string;
  displayName?: string;
  email?: string;
}

function toSession(principal: PrincipalBody | undefined): Session {
  return {
    principalId: String(principal?.principalId ?? ""),
    email: String(principal?.email ?? ""),
    displayName: String(principal?.displayName ?? principal?.email ?? ""),
  };
}

async function refusal(res: Response): Promise<AuthError> {
  let code = "auth.failed";
  let message = "The sign-in did not work. Try again.";
  try {
    const body = (await res.json()) as { error?: { code?: string; userMessage?: string } };
    if (body.error?.code) code = body.error.code;
    if (body.error?.userMessage) message = body.error.userMessage;
  } catch {
    // The body was not JSON: keep the generic message.
  }
  return new AuthError(code, message, res.status);
}

/** The only implementation: it talks to the account service over HTTP. */
export function httpAuth(options: HttpAuthOptions = {}): AuthPort {
  const base = (options.base ?? "/v1/auth").replace(/\/$/, "");
  const loginOrigin = originOf(options.base ?? "");
  const loginBase = (options.loginBase ?? (loginOrigin === null ? LOGIN_BASE : loginOrigin + LOGIN_BASE)).replace(
    /\/$/,
    "",
  );
  const call = (url: string, init?: RequestInit): Promise<Response> =>
    (options.fetch ?? fetch)(url, { credentials: "include", ...init });
  const post = (url: string, body: unknown): Promise<Response> =>
    call(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return {
    async getSession() {
      const res = await call(`${base}/me`);
      if (res.status === 401 || res.status === 403) return null;
      if (!res.ok) throw await refusal(res);
      const body = (await res.json()) as { principal?: PrincipalBody };
      return body.principal ? toSession(body.principal) : null;
    },
    async signOut() {
      const res = await post(`${loginBase}/signout`, {});
      if (!res.ok) throw await refusal(res);
    },
  };
}
