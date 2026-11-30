// Firebase identity route of herbarium: a signed-in person gets a Firebase identity,
// with honest states when unconfigured. Run from the repository root:
// pnpm product verify vitest apps/herbarium/test/host/firebase-token.test.ts --expect 3
import { describe, expect, it } from "vitest";
import { handleFirebaseTokenRequest } from "../../src/server/firebase-token.js";
import type { PlatformSession } from "../../src/server/session.js";

const SESSION: PlatformSession = {
  principalId: "p-1",
  tenantId: "t-1",
  memberships: [{ tenantId: "t-1", role: "member" }],
};

describe("herbarium firebase identity route", () => {
  it("no session gives 401", async () => {
    const response = await handleFirebaseTokenRequest(new Request("https://herbarium.test/api/firebase-token", { method: "POST" }), {
      session: async () => null,
      mint: async () => "token-x",
    });
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ status: "error", error: { code: "auth.signed_out" } });
  });

  it("a session gives 200 and the token of the double for the principal id", async () => {
    const seen: string[] = [];
    const response = await handleFirebaseTokenRequest(new Request("https://herbarium.test/api/firebase-token", { method: "POST" }), {
      session: async () => SESSION,
      mint: async (principalId) => {
        seen.push(principalId);
        return `token-for-${principalId}`;
      },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ token: "token-for-p-1" });
    expect(seen).toEqual(["p-1"]);
  });

  it("a missing service account gives 503 firebase.not_configured", async () => {
    const response = await handleFirebaseTokenRequest(new Request("https://herbarium.test/api/firebase-token", { method: "POST" }), {
      session: async () => SESSION,
      mint: null,
    });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "firebase.not_configured" });
  });
});
