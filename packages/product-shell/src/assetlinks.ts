// The app-link verification file a product serves at /.well-known/assetlinks.json (ANDR-PLAY-02).
// Android opens https links of the product's hosts inside the app only when the host serves this file and it names the app's package and the SHA-256
// fingerprint of the key that signs the app. The fingerprints are the owner's (the upload key and the Play App Signing key): they are given to these
// functions from configuration and are never written in the repository. No file is published until they are given.

export interface AssetLinksDeclaration {
  /** The Android application id, for example com.example.app. */
  applicationId: string;
  /** The hosts the app opens, for example app.example.com. */
  hosts: readonly string[];
}

/** A framework-neutral answer: a route handler turns it into its own response type. */
export interface HttpAnswer {
  status: number;
  headers: Record<string, string>;
  body: string;
}

const APPLICATION_ID = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;
const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

/** Reads a list of fingerprints from configuration text (commas, spaces or new lines between them), upper-cases them and drops repeats. An empty or missing text is an empty list. A malformed one throws. */
export function parseFingerprints(text: string | undefined): string[] {
  if (text === undefined) return [];
  const out: string[] = [];
  for (const raw of text.split(/[\s,]+/)) {
    if (raw === "") continue;
    const fingerprint = raw.toUpperCase();
    if (!FINGERPRINT.test(fingerprint)) throw new RangeError("android.fingerprint: " + raw.slice(0, 20) + " is not 32 hexadecimal pairs separated by colons");
    if (!out.includes(fingerprint)) out.push(fingerprint);
  }
  return out;
}

function hostOf(requestHost: string | null): string | null {
  if (requestHost === null) return null;
  const host = requestHost.trim().toLowerCase().replace(/:\d+$/, "");
  return host === "" ? null : host;
}

function notFound(): HttpAnswer {
  return { status: 404, headers: { "content-type": "text/plain; charset=utf-8" }, body: "Not found\n" };
}

/**
 * The answer for GET /.well-known/assetlinks.json. 404 for a host the app does not declare and 404 until the owner has given at least one fingerprint
 * (an empty or invented statement would make Android refuse the link for hours). A malformed application id or fingerprint throws: it is a configuration error.
 */
export function serveAssetLinks(input: { declaration: AssetLinksDeclaration; requestHost: string | null; fingerprints: readonly string[] }): HttpAnswer {
  const { declaration, fingerprints } = input;
  if (!APPLICATION_ID.test(declaration.applicationId)) throw new RangeError("android.application_id: " + declaration.applicationId);
  for (const f of fingerprints) {
    if (!FINGERPRINT.test(f)) throw new RangeError("android.fingerprint: " + f.slice(0, 20) + " is not 32 hexadecimal pairs separated by colons");
  }
  const host = hostOf(input.requestHost);
  if (host === null || !declaration.hosts.map((h) => h.toLowerCase()).includes(host)) return notFound();
  if (fingerprints.length === 0) return notFound();
  const statement = [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: { namespace: "android_app", package_name: declaration.applicationId, sha256_cert_fingerprints: [...fingerprints] },
    },
  ];
  return {
    status: 200,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=3600" },
    body: JSON.stringify(statement, null, 2) + "\n",
  };
}
