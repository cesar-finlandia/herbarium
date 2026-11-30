import { describe, it, expect } from "vitest";
import { parseFingerprints, serveAssetLinks } from "./assetlinks.js";

const FP_A = Array.from({ length: 32 }, (_, i) => (i + 16).toString(16).toUpperCase().padStart(2, "0")).join(":");
const FP_B = Array.from({ length: 32 }, (_, i) => (255 - i).toString(16).toUpperCase().padStart(2, "0")).join(":");
const DECL = { applicationId: "com.example.fieldnotes", hosts: ["app.fieldnotes.example"] } as const;

describe("assetlinks", () => {
  it("reads fingerprints from configuration text, upper-cases them and drops repeats", () => {
    expect(parseFingerprints(undefined)).toEqual([]);
    expect(parseFingerprints("  ")).toEqual([]);
    expect(parseFingerprints(FP_A.toLowerCase() + ", " + FP_B + "\n" + FP_A)).toEqual([FP_A, FP_B]);
  });

  it("refuses a malformed fingerprint", () => {
    expect(() => parseFingerprints("AA:BB")).toThrow("android.fingerprint: AA:BB");
    expect(() => parseFingerprints(FP_A + ",not-a-fingerprint")).toThrow("android.fingerprint: not-a-fingerprint");
  });

  it("serves the statement of the app's package and keys, as JSON that ends in a newline", () => {
    const answer = serveAssetLinks({ declaration: DECL, requestHost: "app.fieldnotes.example", fingerprints: [FP_A, FP_B] });
    expect(answer.status).toBe(200);
    expect(answer.headers["content-type"]).toBe("application/json; charset=utf-8");
    expect(answer.headers["cache-control"]).toBe("public, max-age=3600");
    expect(answer.body.endsWith("\n")).toBe(true);
    expect(JSON.parse(answer.body)).toEqual([
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: { namespace: "android_app", package_name: "com.example.fieldnotes", sha256_cert_fingerprints: [FP_A, FP_B] },
      },
    ]);
    expect(answer.body).toBe(
      JSON.stringify(
        [{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: "com.example.fieldnotes", sha256_cert_fingerprints: [FP_A, FP_B] } }],
        null,
        2,
      ) + "\n",
    );
  });

  it("matches the host without its case or its port", () => {
    expect(serveAssetLinks({ declaration: DECL, requestHost: "APP.Fieldnotes.Example:443", fingerprints: [FP_A] }).status).toBe(200);
  });

  it("answers 404 for a host the app does not declare, or none", () => {
    expect(serveAssetLinks({ declaration: DECL, requestHost: "other.example", fingerprints: [FP_A] }).status).toBe(404);
    expect(serveAssetLinks({ declaration: DECL, requestHost: null, fingerprints: [FP_A] }).status).toBe(404);
    expect(serveAssetLinks({ declaration: DECL, requestHost: "  ", fingerprints: [FP_A] }).status).toBe(404);
  });

  it("answers 404 until the owner has given a fingerprint, and never publishes an empty statement", () => {
    const answer = serveAssetLinks({ declaration: DECL, requestHost: "app.fieldnotes.example", fingerprints: [] });
    expect(answer.status).toBe(404);
    expect(answer.body).toBe("Not found\n");
    expect(answer.body).not.toContain("sha256_cert_fingerprints");
  });

  it("throws on a malformed application id or fingerprint, which is a configuration error", () => {
    expect(() => serveAssetLinks({ declaration: { applicationId: "Not An Id", hosts: DECL.hosts }, requestHost: "app.fieldnotes.example", fingerprints: [FP_A] })).toThrow("android.application_id");
    expect(() => serveAssetLinks({ declaration: DECL, requestHost: "app.fieldnotes.example", fingerprints: ["aa:bb"] })).toThrow("android.fingerprint");
  });
});
