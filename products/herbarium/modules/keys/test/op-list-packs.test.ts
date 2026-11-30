import { describe, expect, it } from "vitest";
import { listPacks } from "../src/op-list-packs.js";
import type { ModuleContext } from "@fp/contract";
import { moduleContext } from "./support/context.js";

async function seedPack(ctx: ModuleContext, over: Record<string, unknown>): Promise<void> {
  await ctx.db.insert("key_pack", { region: "Nordics", licence: "CC-BY-4.0", source_url: "", attribution: "By A. Uthor.", taxa: 1, rules: 2, photos: 3, bytes: 100, updated_at: "2026-01-01T00:00:00.000Z", ...over });
}

describe("listPacks", () => {
  it("an empty account lists no packs and an empty cursor", async () => {
    expect(await listPacks(moduleContext("keys"), {})).toEqual({ status: "ok", value: { items: [], nextCursor: "" } });
  });

  it("two packs are listed by title with their licence, attribution and sizes", async () => {
    const ctx = moduleContext("keys");
    await seedPack(ctx, { title: "Zeta" });
    await seedPack(ctx, { title: "Alder", licence: "CC0-1.0", attribution: "By B. Author.", bytes: 40, photos: 1 });
    expect(await listPacks(ctx, {})).toEqual({
      status: "ok",
      value: {
        items: [
          { id: expect.any(String), about: { title: "Alder", region: "Nordics", credit: { licence: "CC0-1.0", attribution: "By B. Author." } }, files: { sizeBytes: 40, photos: 1, updatedAt: "2026-01-01T00:00:00.000Z" } },
          { id: expect.any(String), about: { title: "Zeta", region: "Nordics", credit: { licence: "CC-BY-4.0", attribution: "By A. Uthor." } }, files: { sizeBytes: 100, photos: 3, updatedAt: "2026-01-01T00:00:00.000Z" } },
        ],
        nextCursor: "",
      },
    });
  });

  it("a limit of 1 gives a next cursor and the next page gives the other pack", async () => {
    const ctx = moduleContext("keys");
    await seedPack(ctx, { title: "Zeta" });
    await seedPack(ctx, { title: "Alder" });
    const first = await listPacks(ctx, { limit: 1 });
    if (first.status !== "ok") throw new Error("expected the first page");
    expect(first.value.items.map((item) => item.about.title)).toEqual(["Alder"]);
    expect(first.value.nextCursor).toBe("1");
    const second = await listPacks(ctx, { cursor: first.value.nextCursor, limit: 1 });
    if (second.status !== "ok") throw new Error("expected the second page");
    expect(second.value.items.map((item) => item.about.title)).toEqual(["Zeta"]);
    expect(second.value.nextCursor).toBe("");
  });
});
