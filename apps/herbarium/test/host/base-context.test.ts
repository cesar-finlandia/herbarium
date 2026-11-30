// Base context of herbarium: the modules get a complete context. Run from the
// repository root: pnpm product verify vitest apps/herbarium/test/host/base-context.test.ts --expect 3
import { describe, expect, it } from "vitest";
import type { AiPort, DbPort, FilesPort } from "@fp/contract";
import { createBaseContext } from "../../src/host/base-context.js";

describe("herbarium base context", () => {
  it("the context carries the tenant, the principal, the product id and the given ports", () => {
    const db = {} as DbPort;
    const files = {} as FilesPort;
    const ai = {} as AiPort;
    const ctx = createBaseContext({
      tenantId: "t-1",
      principalId: "p-1",
      db,
      files,
      ai,
      config: { lane: "on_device" },
    });
    expect(ctx.tenantId).toBe("t-1");
    expect(ctx.correlation.principalId).toBe("p-1");
    expect(ctx.productId).toBe("herbarium");
    expect(ctx.capabilityId).toBe("host");
    expect(ctx.db).toBe(db);
    expect(ctx.files).toBe(files);
    expect(ctx.ai).toBe(ai);
    expect(ctx.config).toEqual({ lane: "on_device" });
  });

  it("step.run runs once and returns its result", async () => {
    const ctx = createBaseContext({
      tenantId: "t-1",
      principalId: null,
      db: {} as DbPort,
      files: {} as FilesPort,
      ai: {} as AiPort,
      config: {},
    });
    let runs = 0;
    const answer = await ctx.step.run("work", { retry: { attempts: 1, backoffMs: 0 }, timeoutMs: 1000 }, async () => {
      runs += 1;
      return { status: "ok" as const, value: 41 + 1 };
    });
    expect(runs).toBe(1);
    expect(answer).toEqual({ status: "ok", value: 42 });
  });

  it("human.checkpoint is refused", async () => {
    const ctx = createBaseContext({
      tenantId: "t-1",
      principalId: "p-1",
      db: {} as DbPort,
      files: {} as FilesPort,
      ai: {} as AiPort,
      config: {},
    });
    const refused = await ctx.human.checkpoint({ label: "x", promptToHuman: "y", decisionSchema: null as never, assigneeRole: "owner", deadlineMs: 1 });
    expect(refused.status).toBe("error");
    if (refused.status !== "error") return;
    expect(refused.error.code).toBe("host.no_human");
    expect(refused.error.class).toBe("validation");
  });
});
