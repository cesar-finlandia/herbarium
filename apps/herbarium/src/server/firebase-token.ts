// The handler of POST /api/firebase-token (DP-APP-HOST §5.8; a route module may export only route handlers, so it lives here): the Firebase identity of the
// signed-in person. With a platform session it returns a Firebase custom token minted by
// the Admin SDK from the service account that exists only in FIREBASE_SERVICE_ACCOUNT_JSON
// (owner input I-01; nothing of it is in the repository). Without the variable it answers
// 503: an honest state, never a stored token.
import type { PlatformSession } from "./session.js";

export interface FirebaseTokenDeps {
  session: (req: Request) => Promise<PlatformSession | null>;
  mint: ((principalId: string) => Promise<string>) | null;
}

export async function handleFirebaseTokenRequest(req: Request, deps: FirebaseTokenDeps): Promise<Response> {
  const found = await deps.session(req);
  if (found === null) {
    return Response.json({ status: "error", error: { code: "auth.signed_out" } }, { status: 401 });
  }
  if (deps.mint === null) {
    return Response.json({ error: "firebase.not_configured" }, { status: 503 });
  }
  const token = await deps.mint(found.principalId);
  return Response.json({ token }, { status: 200 });
}
