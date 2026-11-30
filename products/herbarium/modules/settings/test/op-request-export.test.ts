import { describe, expect, it } from "vitest";
import { requestExport } from "../src/op-request-export.js";
import { moduleContext } from "./support/context.js";

describe("requestExport", () => {
  it("an export request is stored and its id returned", async () => {
    const ctx = moduleContext("settings");
    const result = await requestExport(ctx, { opId: "op-1" });
    if (result.status !== "ok") throw new Error("expected a request id");
    expect(result.value.requestId).toMatch(/^.+$/);
    const found = await ctx.db.select("setting", { key: "export:op-1" });
    if (found.status !== "ok") throw new Error("expected a select");
    expect(found.value).toHaveLength(1);
  });

  it("the same operation id returns the same request", async () => {
    const ctx = moduleContext("settings");
    const first = await requestExport(ctx, { opId: "op-1" });
    const second = await requestExport(ctx, { opId: "op-1" });
    if (first.status !== "ok" || second.status !== "ok") throw new Error("expected request ids");
    expect(second.value).toEqual(first.value);
    const found = await ctx.db.select("setting", { key: "export:op-1" });
    if (found.status !== "ok") throw new Error("expected a select");
    expect(found.value).toHaveLength(1);
  });
});
