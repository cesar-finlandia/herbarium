// Member gate of the modules route (order 015): a non-owner calling anything
// outside the six circle operations answers 403 without dispatching.
// Run from the repository root:
// pnpm product verify vitest apps/herbarium/test/host/modules-handler.test.ts --expect 4
import { describe, expect, it } from "vitest";
import { handleModulesRequest, type ModulesRouteDeps } from "../../src/server/modules-handler.js";
import type { PlatformSession } from "../../src/server/session.js";

function depsFor(session: PlatformSession | null): ModulesRouteDeps {
  return {
    session: async () => session,
    base: () => {
      throw new Error("must not dispatch: the member gate refuses first");
    },
    operatorTenant: undefined,
    send: async () => ({ status: "ok" as const }),
  };
}

function memberSession(tenantId: string, role: string, requested: string | null = null): PlatformSession {
  return {
    principalId: "usr_member",
    tenantId,
    memberships: [{ tenantId, role }],
    requested,
    email: "member@example.test",
    displayName: "Member",
  };
}

function request(): Request {
  return new Request("http://localhost:4114/api/modules/workspace/manage_records", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ input: { opId: "op-test-1" } }),
  });
}

describe("herbarium modules route member gate", () => {
  it("a member calling workspace.manage_records answers 403 module.forbidden", async () => {
    const reply = await handleModulesRequest(request(), { module: "workspace", operation: "manage_records" }, depsFor(memberSession("ten_owner", "member")));
    expect(reply.status).toBe(403);
    const body = (await reply.json()) as { status: string; error: { code: string; class: string } };
    expect(body.status).toBe("error");
    expect(body.error.code).toBe("module.forbidden");
    expect(body.error.class).toBe("authorization");
  });

  it("a member calling circle.invite_member answers 403 (not in the six)", async () => {
    const reply = await handleModulesRequest(request(), { module: "circle", operation: "invite_member" }, depsFor(memberSession("ten_owner", "member")));
    expect(reply.status).toBe(403);
    expect(((await reply.json()) as { error: { code: string } }).error.code).toBe("module.forbidden");
  });

  it("a member calling circle.suggest_species passes the gate (dispatch attempted)", async () => {
    await expect(
      handleModulesRequest(request(), { module: "circle", operation: "suggest_species" }, depsFor(memberSession("ten_owner", "member"))),
    ).rejects.toThrow("must not dispatch");
  });

  it("an owner calling workspace.manage_records passes the gate (dispatch attempted)", async () => {
    await expect(
      handleModulesRequest(request(), { module: "workspace", operation: "manage_records" }, depsFor(memberSession("ten_own", "owner"))),
    ).rejects.toThrow("must not dispatch");
  });

  it("a person outside the account may call circle.read_shared on it", async () => {
    await expect(
      handleModulesRequest(
        request(),
        { module: "circle", operation: "read_shared" },
        depsFor(memberSession("ten_own", "member", "ten_foreignaccount1")),
      ),
    ).rejects.toThrow("must not dispatch");
  });

  it("a person outside the account may not call workspace.manage_records on it", async () => {
    const reply = await handleModulesRequest(
      request(),
      { module: "workspace", operation: "manage_records" },
      depsFor(memberSession("ten_own", "member", "ten_foreignaccount1")),
    );
    expect(reply.status).toBe(403);
    expect(((await reply.json()) as { error: { code: string } }).error.code).toBe("module.forbidden");
  });

  it("a malformed account name is refused", async () => {
    const reply = await handleModulesRequest(
      request(),
      { module: "circle", operation: "read_shared" },
      depsFor(memberSession("ten_own", "member", "not-a-tenant")),
    );
    expect(reply.status).toBe(403);
    expect(((await reply.json()) as { error: { code: string } }).error.code).toBe("module.forbidden");
  });
});
