import { describe, expect, it } from "vitest";
import { nativityAndStatus } from "../src/op-nativity-and-status.js";
import type { ModuleContext } from "@fp/contract";
import { moduleContext } from "./support/context.js";

async function seedPack(ctx: ModuleContext): Promise<string> {
  const made = await ctx.db.insert("key_pack", { title: "Nordic key", region: "Nordics", licence: "CC-BY-4.0", source_url: "", attribution: "By A. Uthor.", taxa: 0, rules: 0, photos: 0, bytes: 0, updated_at: "2026-01-01T00:00:00.000Z" });
  if (made.status !== "ok") throw new Error("expected a pack");
  return made.value.id;
}

async function seedTaxon(ctx: ModuleContext, packId: string, over: Record<string, unknown> = {}): Promise<string> {
  const made = await ctx.db.insert("taxon", { pack_id: packId, parent_id: "", rank: "species", name: "Betula pendula", authority: "", common_name: "", family: "Betulaceae", description: "", nativity: "", nativity_region: "", status: "", status_source: "", ...over });
  if (made.status !== "ok") throw new Error("expected a taxon");
  return made.value.id;
}

describe("nativityAndStatus", () => {
  it("a taxon with a stated status returns it with its source", async () => {
    const ctx = moduleContext("keys");
    const packId = await seedPack(ctx);
    const taxon = await seedTaxon(ctx, packId, { nativity: "native", nativity_region: "Nordics", status: "LC", status_source: "Red List 2024" });
    expect(await nativityAndStatus(ctx, { taxonId: taxon, region: "Nordics" })).toEqual({
      status: "ok",
      value: { nativity: "native", status: "LC", source: "Red List 2024" },
    });
  });

  it("a taxon with nothing stated returns an empty object", async () => {
    const ctx = moduleContext("keys");
    const taxon = await seedTaxon(ctx, await seedPack(ctx), {});
    expect(await nativityAndStatus(ctx, { taxonId: taxon })).toEqual({ status: "ok", value: {} });
  });

  it("a nativity stated for another region is omitted", async () => {
    const ctx = moduleContext("keys");
    const packId = await seedPack(ctx);
    const taxon = await seedTaxon(ctx, packId, { nativity: "native", nativity_region: "Nordics", status: "LC", status_source: "Red List 2024" });
    expect(await nativityAndStatus(ctx, { taxonId: taxon, region: "Alps" })).toEqual({
      status: "ok",
      value: { status: "LC", source: "Red List 2024" },
    });
  });

  it("an unknown taxon is not_found", async () => {
    const result = await nativityAndStatus(moduleContext("keys"), { taxonId: "id_missing" });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("keys.not_found");
  });
});
