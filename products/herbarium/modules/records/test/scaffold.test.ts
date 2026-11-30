import { describe, expect, it } from "vitest";
import { moduleContext } from "./support/context.js";

describe("scaffold", () => {
  it("moduleContext carries the module id and the operations of the doubles it is given", () => {
    expect(moduleContext("records").module).toBe("records");
    const ctx = moduleContext("records", { other: { operations: { f: 1 } } });
    const ops = ctx.client({ module: "other" } as never) as { f: unknown };
    expect(ops.f).toBe(1);
  });

  it("moduleContext gives a working database", async () => {
    const ctx = moduleContext("records");
    const ins = await ctx.db.insert("scratch", { a: 1 });
    expect(ins.status).toBe("ok");
    const sel = await ctx.db.select("scratch", { a: 1 });
    expect(sel.status).toBe("ok");
    if (sel.status !== "ok") return;
    expect(sel.value).toHaveLength(1);
    expect(sel.value[0]).toEqual(expect.objectContaining({ a: 1 }));
  });
});
