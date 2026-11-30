import http from "node:http";
import type { AddressInfo } from "node:net";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { httpAuth } from "./auth.js";

// A real HTTP server speaks the contract of apps/api `/v1/auth/*` (routes/auth.ts); the port under test is
// the real httpAuth over a real socket. The server exists for this file only and is closed after it.
interface Seen {
  method: string;
  url: string;
  body: unknown;
}
const seen: Seen[] = [];
let server: http.Server;
let base = "";

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      const body: unknown = raw === "" ? null : JSON.parse(raw);
      seen.push({ method: req.method ?? "", url: req.url ?? "", body });
      const json = (status: number, payload: unknown): void => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(payload));
      };
      if (req.url === "/v1/auth/me") {
        const signedIn = req.headers.cookie?.includes("session=ok") === true;
        if (!signedIn) return json(401, { error: { code: "auth.missing", userMessage: "Authentication required." } });
        return json(200, { principal: { principalId: "p_1", displayName: "Ana", email: "ana@example.test" }, memberships: [] });
      }
      if (req.url === "/v1/login/signout") return json(200, { signedOut: true, everywhere: false });
      return json(404, {});
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/auth`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe("httpAuth", () => {
  it("getSession is null without the server's cookie and the principal with it", async () => {
    expect(await httpAuth({ base }).getSession()).toBeNull();
    const withCookie = httpAuth({ base, fetch: (input, init) => fetch(input, { ...init, headers: { cookie: "session=ok" } }) });
    expect(await withCookie.getSession()).toEqual({ principalId: "p_1", email: "ana@example.test", displayName: "Ana" });
  });

  it("signOut posts to /signout", async () => {
    seen.length = 0;
    await httpAuth({ base }).signOut();
    expect(seen[0]?.url).toBe("/v1/login/signout");
  });
});
