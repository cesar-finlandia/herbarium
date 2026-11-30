import { describe, expect, it } from "vitest";
import { moduleContext } from "./support/context.js";

describe("scaffold", () => {
  it("moduleContext carries the module id and the operations of the doubles it is given", () => {
    expect(moduleContext("rules").module).toBe("rules");
    const ops = moduleContext("rules", { other: { operations: { f: 1 } } }).client({ module: "other" } as never) as unknown as { f: number };
    expect(ops.f).toBe(1);
  });

  it("moduleContext gives a working database", async () => {
    const ctx = moduleContext("rules");
    const ins = await ctx.db.insert("scratch", { a: 1 });
    expect(ins.status).toBe("ok");
    const sel = await ctx.db.select("scratch", { a: 1 });
    if (sel.status !== "ok") throw new Error("expected select ok");
    expect(sel.value).toEqual([expect.objectContaining({ a: 1 })]);
  });
});
