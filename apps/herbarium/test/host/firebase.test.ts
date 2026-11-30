// Firebase client setup of herbarium: the identity and the security checks are real
// code paths with honest states when unconfigured. Run from the repository root:
// pnpm product verify vitest apps/herbarium/test/host/firebase.test.ts --expect 2
import { describe, expect, it } from "vitest";
import { initFirebase } from "../../src/host/firebase.js";

const CONFIG = JSON.stringify({ projectId: "herbarium-test", appId: "1:1:web:one", apiKey: "test-key" });

describe("herbarium firebase client setup", () => {
  it("a missing configuration returns null", () => {
    expect(initFirebase({}, "localhost")).toBeNull();
    expect(initFirebase({ NEXT_PUBLIC_FIREBASE_CONFIG: "" }, "localhost")).toBeNull();
  });

  it("a debug flag on a host other than localhost is refused with appcheck.debug_refused", () => {
    expect(() =>
      initFirebase(
        {
          NEXT_PUBLIC_FIREBASE_CONFIG: CONFIG,
          NEXT_PUBLIC_APPCHECK_SITE_KEY: "site-key",
          NEXT_PUBLIC_APPCHECK_DEBUG: "true",
        },
        "example.com",
      ),
    ).toThrow("appcheck.debug_refused");
  });
});
