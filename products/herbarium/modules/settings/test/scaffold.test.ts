import { describe, expect, it } from "vitest";
import { moduleContext } from "./support/context.js";

describe("scaffold", () => {
  it("moduleContext carries the module id and the operations of the doubles it is given", () => {
    const ctx = moduleContext("settings", { other: { operations: { f: 1 } } });
    expect(ctx.module).toEqual("settings");
    expect(ctx.client({ module: "other" } as never)).toMatchObject({ f: 1 });
  });

  it("moduleContext gives a working database", async () => {
    const ctx = moduleContext("settings");
    const made = await ctx.db.insert("scratch", { a: 1 });
    expect(made.status).toEqual("ok");
    const found = await ctx.db.select("scratch", { a: 1 });
    if (found.status !== "ok") throw new Error("expected a select");
    expect(found.value).toHaveLength(1);
  });
});
