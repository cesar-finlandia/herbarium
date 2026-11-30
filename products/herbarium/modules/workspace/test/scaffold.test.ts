import { describe, expect, it } from "vitest";
import { moduleContext } from "./support/context.js";

describe("scaffold", () => {
  it("moduleContext carries the module id and the operations of the doubles it is given", () => {
    expect(moduleContext("workspace").module).toBe("workspace");
    const ctx = moduleContext("workspace", { other: { operations: { f: 1 } } });
    expect((ctx.client({ module: "other" } as never) as unknown as { f: number }).f).toBe(1);
  });

  it("moduleContext gives a working database", async () => {
    const ctx = moduleContext("workspace");
    await (ctx as unknown as { db: { insert: (e: string, r: unknown) => Promise<unknown> } }).db.insert("scratch", { a: 1 });
    const rows = await (ctx as unknown as { db: { select: (e: string, q: unknown) => Promise<{ status: string; value?: unknown[] }> } }).db.select("scratch", { a: 1 });
    expect(rows.status).toBe("ok");
    if (rows.status !== "ok" || rows.value === undefined) return;
    expect(rows.value.length).toBe(1);
    expect((rows.value[0] as unknown as { a: number }).a).toBe(1);
  });
});
