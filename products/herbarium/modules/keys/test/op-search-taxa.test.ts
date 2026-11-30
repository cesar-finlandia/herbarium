import { describe, expect, it } from "vitest";
import { searchTaxa } from "../src/op-search-taxa.js";
import type { ModuleContext } from "@fp/contract";
import { moduleContext } from "./support/context.js";

async function seedTaxon(ctx: ModuleContext, packId: string, over: Record<string, unknown>): Promise<void> {
  await ctx.db.insert("taxon", { pack_id: packId, parent_id: "", rank: "species", name: "Betula pendula", authority: "", common_name: "", family: "Betulaceae", description: "", nativity: "", nativity_region: "", status: "", status_source: "", ...over });
}

async function seedPack(ctx: ModuleContext, title: string): Promise<string> {
  const made = await ctx.db.insert("key_pack", { title, region: "Nordics", licence: "CC-BY-4.0", source_url: "", attribution: "By A. Uthor.", taxa: 0, rules: 0, photos: 0, bytes: 0, updated_at: "2026-01-01T00:00:00.000Z" });
  if (made.status !== "ok") throw new Error("expected a pack");
  return made.value.id;
}

describe("searchTaxa", () => {
  it("a scientific name finds its species", async () => {
    const ctx = moduleContext("keys");
    const packId = await seedPack(ctx, "Nordic key");
    await seedTaxon(ctx, packId, {});
    const result = await searchTaxa(ctx, { query: "betula" });
    if (result.status !== "ok") throw new Error("expected taxa");
    expect(result.value.items.map((item) => item.names.name)).toEqual(["Betula pendula"]);
  });

  it("a common name finds its species", async () => {
    const ctx = moduleContext("keys");
    const packId = await seedPack(ctx, "Nordic key");
    await seedTaxon(ctx, packId, { common_name: "Silver birch" });
    const result = await searchTaxa(ctx, { query: "silver" });
    if (result.status !== "ok") throw new Error("expected taxa");
    expect(result.value.items.map((item) => item.names.name)).toEqual(["Betula pendula"]);
  });

  it("an exact match comes before a prefix and a prefix before a contained match", async () => {
    const ctx = moduleContext("keys");
    const packId = await seedPack(ctx, "Nordic key");
    await seedTaxon(ctx, packId, { name: "Betula alnus", family: "Betulaceae" });
    await seedTaxon(ctx, packId, { name: "Alnus glutinosa", common_name: "Black alder", family: "Betulaceae" });
    await seedTaxon(ctx, packId, { name: "Alnus crispa", common_name: "Alnus", family: "Betulaceae" });
    const result = await searchTaxa(ctx, { query: "alnus" });
    if (result.status !== "ok") throw new Error("expected taxa");
    expect(result.value.items.map((item) => item.names.name)).toEqual(["Alnus crispa", "Alnus glutinosa", "Betula alnus"]);
  });

  it("the rank filter keeps only that rank", async () => {
    const ctx = moduleContext("keys");
    const packId = await seedPack(ctx, "Nordic key");
    await seedTaxon(ctx, packId, {});
    await seedTaxon(ctx, packId, { rank: "genus", name: "Betula", family: "Betulaceae" });
    const result = await searchTaxa(ctx, { query: "betula", rank: "genus" });
    if (result.status !== "ok") throw new Error("expected taxa");
    expect(result.value.items.map((item) => item.names.name)).toEqual(["Betula"]);
  });

  it("the pack filter keeps only that pack's taxa", async () => {
    const ctx = moduleContext("keys");
    const first = await seedPack(ctx, "First key");
    const second = await seedPack(ctx, "Second key");
    await seedTaxon(ctx, first, {});
    await seedTaxon(ctx, second, { name: "Betula pubescens" });
    const result = await searchTaxa(ctx, { query: "betula", packId: second });
    if (result.status !== "ok") throw new Error("expected taxa");
    expect(result.value.items.map((item) => item.names.name)).toEqual(["Betula pubescens"]);
  });

  it("an empty query is refused", async () => {
    const result = await searchTaxa(moduleContext("keys"), { query: "  " });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("keys.rejected");
  });
});
