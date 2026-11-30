import { describe, expect, it } from "vitest";
import { moduleContext } from "./support/context.js";

describe("scaffold", () => {
  it("moduleContext carries the module id and the operations of the doubles it is given", () => {
    expect(moduleContext("runs").module).toBe("runs");
    const ctx = moduleContext("runs", { other: { operations: { f: 1 } } });
    const ops = ctx.client({ module: "other" } as never) as unknown as Record<string, unknown>;
    expect(ops["f"]).toBe(1);
  });

  it("moduleContext gives a working database", async () => {
    const ctx = moduleContext("runs");
    const inserted = await ctx.db.insert("scratch", { a: 1 });
    expect(inserted.status).toBe("ok");
    const selected = await ctx.db.select("scratch", { a: 1 });
    expect(selected.status).toBe("ok");
    if (selected.status === "ok") expect(selected.value).toHaveLength(1);
  });
});
