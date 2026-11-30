// Route POST /api/firebase-token (DP-APP-HOST §5.8): the Firebase identity of the
// signed-in person. With a platform session it returns a Firebase custom token minted by
// the Admin SDK from the service account that exists only in FIREBASE_SERVICE_ACCOUNT_JSON
// (owner input I-01; nothing of it is in the repository). Without the variable it answers
// 503: an honest state, never a stored token.
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { handleFirebaseTokenRequest } from "../../../server/firebase-token.js";
import { resolvePlatformSession } from "../../../server/session.js";

function adminMint(): ((principalId: string) => Promise<string>) | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (raw === undefined || raw === "") return null;
  const app = getApps()[0] ?? initializeApp({ credential: cert(JSON.parse(raw)) });
  const auth = getAuth(app);
  return (principalId: string) => auth.createCustomToken(principalId);
}

export async function POST(req: Request): Promise<Response> {
  return handleFirebaseTokenRequest(req, {
    session: (r) => resolvePlatformSession(r),
    mint: adminMint(),
  });
}
