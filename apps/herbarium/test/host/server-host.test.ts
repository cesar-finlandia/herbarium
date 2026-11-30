// Server host of herbarium: the server answers module calls behind the session and
// refuses operator operations to others. The handler runs against a real in-memory
// database context (the testkit's). Run from the repository root:
// pnpm product verify vitest apps/herbarium/test/host/server-host.test.ts --expect 4
import { describe, expect, it } from "vitest";
import type { CapabilityId, ProductId, TenantId } from "@fp/kernel";
import { createInMemoryContext } from "@fp/contract/testkit";
import { handleModulesRequest } from "../../src/server/modules-handler.js";
import type { ModulesRouteDeps } from "../../src/server/modules-handler.js";
import type { PlatformSession } from "../../src/server/session.js";

// Order 015: the modules route refuses workspace operations to non-owners, so the
// shape tests below sign in as the owner; member access is pinned to 403 by
// modules-handler.test.ts.
const SESSION: PlatformSession = {
  principalId: "p-1",
  tenantId: "t-1",
  memberships: [{ tenantId: "t-1", role: "owner" }],
  requested: null,
  email: "owner@example.test",
  displayName: "Owner",
};

function deps(): ModulesRouteDeps {
  return {
    session: async (req) => (req.headers.get("cookie") === null ? null : SESSION),
    base: () =>
      createInMemoryContext({
        tenantId: "t-1" as TenantId,
        productId: "herbarium" as ProductId,
        capabilityId: "host" as CapabilityId,
        config: {},
        aiResponses: {},
      }),
    operatorTenant: "operator-tenant",
    send: async () => ({ status: "ok" }),
  };
}

function post(path: string, body: unknown, cookie: string | null): Request {
  return new Request(`https://herbarium.test${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(cookie === null ? {} : { cookie }),
    },
    body: JSON.stringify(body),
  });
}

describe("herbarium server host", () => {
  it("no cookie gives 401", async () => {
    const response = await handleModulesRequest(
      post("/api/modules/workspace/list_day_logs", { input: {} }, null),
      { module: "workspace", operation: "list_day_logs" },
      deps(),
    );
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ status: "error", error: { code: "auth.signed_out" } });
  });

  it("an unknown module gives 404", async () => {
    const response = await handleModulesRequest(
      post("/api/modules/nope/list_day_logs", { input: {} }, "fpl_sid=abc"),
      { module: "nope", operation: "list_day_logs" },
      deps(),
    );
    expect(response.status).toBe(404);
    const body = await response.json();
    expect(body.status).toBe("error");
    expect(body.error.code).toBe("module.unknown_module");
  });

  it("a validation error gives 400 and an ok result 200", async () => {
    const invalid = await handleModulesRequest(
      post("/api/modules/workspace/start_day_log", { input: {} }, "fpl_sid=abc"),
      { module: "workspace", operation: "start_day_log" },
      deps(),
    );
    expect(invalid.status).toBe(400);
    const listed = await handleModulesRequest(
      post("/api/modules/workspace/list_day_logs", { input: {} }, "fpl_sid=abc"),
      { module: "workspace", operation: "list_day_logs" },
      deps(),
    );
    expect(listed.status).toBe(200);
    expect(await listed.json()).toEqual({ status: "ok", value: { items: [], keys: [], nextCursor: "" } });
  });

  it("a non-operator calling operate_platform gives 403", async () => {
    const response = await handleModulesRequest(
      post("/api/modules/workspace/operate_platform", { input: { opId: "op-1" } }, "fpl_sid=abc"),
      { module: "workspace", operation: "operate_platform" },
      deps(),
    );
    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.status).toBe("error");
    expect(body.error.code).toBe("module.forbidden");
  });
});
