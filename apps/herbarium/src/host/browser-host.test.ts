import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { err, makeError } from "@fp/kernel";
import type { AiPort } from "@fp/contract";
import { contract as workspaceContract } from "../../../../products/herbarium/modules/workspace/contract/index.js";
import { createBaseContext } from "./base-context.js";
import { callerFor, createBrowserHost } from "./browser-host.js";
import { openDeviceDb } from "./device-db.js";

describe("browser caller header (C-006 §2)", () => {
  it("attributes circle calls to the workspace", () => {
    expect(callerFor("circle", "share_scope")).toBe("workspace");
    expect(callerFor("circle", "invite_member")).toBe("workspace");
  });
  it("prefers the workspace when several local modules declare the operation", () => {
    // Both settings and the workspace consume circle.circle_count.
    expect(callerFor("circle", "circle_count")).toBe("workspace");
  });
  it("keeps the historical web caller when no local module declares the operation", () => {
    expect(callerFor("vocab", "search_taxa")).toBe("web");
  });
});

// The pages pass bare `fetch` as the host fetcher. A method-style call would
// run it with the deps object as receiver, which the browser rejects (Illegal
// invocation) before any request is made — every remote call then failed as
// `module.unavailable` ("The cloud is not reachable.") with no network trace,
// which hid the circle list and the outing sheet behind a cloud error in long
// seed sessions. The host must call the fetcher with no receiver.
// The browser host carries the chosen account on every remote call (DP-WEB-06
// §2): the server acts on the named account, and an anonymous call carries
// none so the server falls back to the caller's own account.
describe("browser account on remote calls", () => {
  function offlineAi(): AiPort {
    return {
      call: async () =>
        err(
          makeError({
            class: "upstream_unavailable",
            code: "ai.unavailable",
            userMessage: "No model is available.",
            operatorDetail: "browser-host account regression: no model",
            retryable: false,
          }),
        ),
      tool: async () =>
        err(
          makeError({
            class: "validation",
            code: "ai.no_tools",
            userMessage: "This product does not use tools.",
            operatorDetail: "browser-host account regression: no tools",
            retryable: false,
          }),
        ),
    };
  }

  async function deviceWithAccount(account: string | null) {
    const device = await openDeviceDb(indexedDB, `herbarium-test-browser-account-${account ?? "none"}`);
    const fetched: { url: string; headers: Record<string, string>; body: unknown }[] = [];
    const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
      fetched.push({
        url: String(url),
        headers: { ...(init?.headers as Record<string, string> | undefined) },
        body: JSON.parse(String(init?.body)),
      });
      return Response.json({ status: "ok", value: { members: [], sensitiveWithheld: 0 } });
    }) as typeof fetch;
    const host = createBrowserHost({
      base: createBaseContext({
        tenantId: "device",
        principalId: "test-gardener",
        db: device.db,
        files: device.files,
        ai: offlineAi(),
        config: {},
      }),
      fetcher,
      origin: "https://herbarium.test",
      currentAccountId: () => account,
    });
    return { device, fetched, host };
  }

  it("the browser host sends the account on every call", async () => {
    const { device, fetched, host } = await deviceWithAccount("ten_abcdefghij1234");
    try {
      const answer = await host.client("web", workspaceContract).manage_circle({
        opId: "op-account-1",
        dayLogId: "day_log-1",
        action: "list",
      });
      expect(answer.status).toBe("ok");
      expect(fetched).toEqual([
        {
          url: "https://herbarium.test/api/modules/circle/share_scope",
          // DP-WEB-06 §2: the named account travels as the x-tenant-id header,
          // which is what the server's session reads (E2E-43 F-43-66: the body
          // account alone left every cross-account call on the caller's tenant).
          headers: expect.objectContaining({ "x-tenant-id": "ten_abcdefghij1234" }),
          body: { input: { dayLogId: "day_log-1" }, account: "ten_abcdefghij1234" },
        },
      ]);
    } finally {
      device.close();
    }
  });

  it("an anonymous call carries no account", async () => {
    const { device, fetched, host } = await deviceWithAccount(null);
    try {
      const answer = await host.client("web", workspaceContract).manage_circle({
        opId: "op-account-2",
        dayLogId: "day_log-1",
        action: "list",
      });
      expect(answer.status).toBe("ok");
      expect(fetched).toEqual([
        {
          url: "https://herbarium.test/api/modules/circle/share_scope",
          headers: expect.not.objectContaining({ "x-tenant-id": expect.anything() }),
          body: { input: { dayLogId: "day_log-1" } },
        },
      ]);
    } finally {
      device.close();
    }
  });
});

describe("browser fetcher receiver", () => {
  function stubAi(): AiPort {
    return {
      call: async () =>
        err(
          makeError({
            class: "upstream_unavailable",
            code: "ai.unavailable",
            userMessage: "No model is available.",
            operatorDetail: "browser-host receiver regression: no model",
            retryable: false,
          }),
        ),
      tool: async () =>
        err(
          makeError({
            class: "validation",
            code: "ai.no_tools",
            userMessage: "This product does not use tools.",
            operatorDetail: "browser-host receiver regression: no tools",
            retryable: false,
          }),
        ),
    };
  }

  it("calls the fetcher with no receiver (bare fetch keeps working)", async () => {
    const device = await openDeviceDb(indexedDB, "herbarium-device");
    try {
      let receivers: unknown[] = [];
      async function brandCheckedFetcher(
        this: unknown,
        url: string | URL | Request,
        init?: RequestInit,
      ): Promise<Response> {
        receivers.push(this);
        if (this !== undefined) throw new TypeError("Illegal invocation");
        void init;
        void url;
        return Response.json({
          status: "ok",
          value: { members: [], sensitiveWithheld: 0 },
        });
      }
      const host = createBrowserHost({
        base: createBaseContext({
          tenantId: "device",
          principalId: "test-gardener",
          db: device.db,
          files: device.files,
          ai: stubAi(),
          config: {},
        }),
        fetcher: brandCheckedFetcher as typeof fetch,
        origin: "https://herbarium.test",
      });
      const client = host.client("web", workspaceContract);
      const listed = await client.manage_circle({
        opId: "op-receiver-1",
        dayLogId: "day_log-1",
        action: "list",
      });
      expect(receivers).toEqual([undefined]);
      expect(listed.status).toBe("ok");
    } finally {
      device.close();
    }
  });
});
