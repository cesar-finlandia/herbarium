import { describe, expect, it } from "vitest";
import { moduleContext } from "./support/context.js";

describe("scaffold", () => {
  it("moduleContext carries the module id and the operations of the doubles it is given", () => {
    const ctx = moduleContext("circle");
    expect(ctx.module).toBe("circle");
    expect(moduleContext("circle", { other: { operations: { f: 1 } } }).client({ module: "other" } as never)).toEqual({ f: 1 });
  });

  it("moduleContext gives a working database", async () => {
    const ctx = moduleContext("circle");
    const made = await ctx.db.insert("scratch", { a: 1 });
    if (made.status !== "ok") throw new Error("expected an insert");
    const found = await ctx.db.select("scratch", { a: 1 });
    if (found.status !== "ok") throw new Error("expected a select");
    expect(found.value.map((row) => row["a"])).toEqual([1]);
  });
});
