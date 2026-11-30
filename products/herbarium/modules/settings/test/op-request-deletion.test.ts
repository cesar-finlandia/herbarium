import { describe, expect, it } from "vitest";
import { requestDeletion } from "../src/op-request-deletion.js";
import { moduleContext } from "./support/context.js";

describe("requestDeletion", () => {
  it("the exact confirmation creates a request with a purge date 30 days ahead", async () => {
    const result = await requestDeletion(moduleContext("settings"), { opId: "op-1", confirmation: "DELETE MY ACCOUNT" });
    if (result.status !== "ok") throw new Error("expected a request");
    const gap = new Date(result.value.purgeAfter).getTime() - Date.now();
    expect(result.value.requestId).toMatch(/^.+$/);
    expect(gap).toBeGreaterThan(29 * 86400000);
    expect(gap).toBeLessThanOrEqual(30 * 86400000);
  });

  it("another text is refused", async () => {
    const ctx = moduleContext("settings");
    const result = await requestDeletion(ctx, { opId: "op-1", confirmation: "delete my account" });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("settings.rejected");
    const kept = await ctx.db.select("deletion_request", {});
    if (kept.status !== "ok") throw new Error("expected a select");
    expect(kept.value).toHaveLength(0);
  });

  it("the same operation id returns the same request", async () => {
    const ctx = moduleContext("settings");
    const input = { opId: "op-1", confirmation: "DELETE MY ACCOUNT" };
    const first = await requestDeletion(ctx, input);
    const second = await requestDeletion(ctx, input);
    if (first.status !== "ok" || second.status !== "ok") throw new Error("expected requests");
    expect(second.value).toEqual(first.value);
    const kept = await ctx.db.select("deletion_request", {});
    if (kept.status !== "ok") throw new Error("expected a select");
    expect(kept.value).toHaveLength(1);
  });
});
