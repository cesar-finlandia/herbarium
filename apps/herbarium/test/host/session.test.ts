// Tenant selection of the platform session (order 015 §2): without X-Tenant-Id
// the first owner membership wins; only with no owner does the first membership win.
// Run from the repository root:
// pnpm product verify vitest apps/herbarium/test/host/session.test.ts --expect 3
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolvePlatformSession } from "../../src/server/session.js";

function me(memberships: Array<{ tenantId: string; role: string }>) {
  return {
    principal: { principalId: "usr_probe", email: "probe@example.test", displayName: "Probe" },
    memberships: memberships.map((m) => ({ tenant: { tenantId: m.tenantId }, role: m.role })),
  };
}

function stubMe(payload: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => payload }) as unknown as Response),
  );
}

function request(headers: Record<string, string> = {}): Request {
  // The platform session rides the first-party cookie; the stubbed /v1/auth/me
  // ignores its value.
  return new Request("http://localhost:4114/api/modules/workspace/list_day_logs", {
    headers: { cookie: "fpl_sid=test-session", ...headers },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("herbarium platform session tenant selection", () => {
  it("without the header selects the first owner membership", async () => {
    stubMe(me([{ tenantId: "ten_guest", role: "member" }, { tenantId: "ten_own", role: "owner" }]));
    const found = await resolvePlatformSession(request());
    expect(found?.tenantId).toBe("ten_own");
  });

  it("without the header and no owner falls back to the first membership", async () => {
    stubMe(me([{ tenantId: "ten_a", role: "member" }, { tenantId: "ten_b", role: "member" }]));
    const found = await resolvePlatformSession(request());
    expect(found?.tenantId).toBe("ten_a");
  });

  it("with X-Tenant-Id of a membership keeps the requested tenant", async () => {
    stubMe(me([{ tenantId: "ten_own", role: "owner" }, { tenantId: "ten_guest", role: "member" }]));
    const found = await resolvePlatformSession(request({ "x-tenant-id": "ten_guest" }));
    expect(found?.tenantId).toBe("ten_guest");
  });

  it("the session names the requested account and the caller's address", async () => {
    stubMe(me([{ tenantId: "ten_own", role: "owner" }]));
    const found = await resolvePlatformSession(request({ "x-tenant-id": "ten_abcdefghij1234" }));
    expect(found?.requested).toBe("ten_abcdefghij1234");
    expect(found?.tenantId).toBe("ten_own");
    expect(found?.email).toBe("probe@example.test");
    expect(found?.displayName).toBe("Probe");
  });
});
