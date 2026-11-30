import { describe, expect, it } from "vitest";
import { traitDiagramData } from "../src/op-trait-diagram-data.js";
import type { ModuleContext } from "@fp/contract";
import { moduleContext } from "./support/context.js";

async function seedPack(ctx: ModuleContext): Promise<string> {
  const made = await ctx.db.insert("key_pack", { title: "Nordic key", region: "Nordics", licence: "CC-BY-4.0", source_url: "", attribution: "By A. Uthor.", taxa: 0, rules: 0, photos: 0, bytes: 0, updated_at: "2026-01-01T00:00:00.000Z" });
  if (made.status !== "ok") throw new Error("expected a pack");
  return made.value.id;
}

async function seedTaxon(ctx: ModuleContext, packId: string): Promise<string> {
  const made = await ctx.db.insert("taxon", { pack_id: packId, parent_id: "", rank: "species", name: "Betula pendula", authority: "", common_name: "", family: "Betulaceae", description: "", nativity: "", nativity_region: "", status: "", status_source: "" });
  if (made.status !== "ok") throw new Error("expected a taxon");
  return made.value.id;
}

async function seedRule(ctx: ModuleContext, packId: string, taxon: string, trait: string): Promise<void> {
  const made = await ctx.db.insert("key_rule", { pack_id: packId, taxon_id: taxon, trait, value: "ovate", unit: "", section: "Leaves", quote: "Leaves ovate." });
  if (made.status !== "ok") throw new Error("expected a rule");
}

describe("traitDiagramData", () => {
  it("leaf traits give the leaf drawing", async () => {
    const ctx = moduleContext("keys");
    const packId = await seedPack(ctx);
    const taxon = await seedTaxon(ctx, packId);
    await seedRule(ctx, packId, taxon, "leaf.shape");
    await seedRule(ctx, packId, taxon, "flower.colour");
    const result = await traitDiagramData(ctx, { taxonId: taxon });
    expect(result).toEqual({
      status: "ok",
      value: { traits: [{ trait: "leaf.shape", value: "ovate" }, { trait: "flower.colour", value: "ovate" }], drawing: "leaf" },
    });
  });

  it("flower traits without leaf traits give the flower drawing", async () => {
    const ctx = moduleContext("keys");
    const packId = await seedPack(ctx);
    const taxon = await seedTaxon(ctx, packId);
    await seedRule(ctx, packId, taxon, "flower.colour");
    const result = await traitDiagramData(ctx, { taxonId: taxon });
    if (result.status !== "ok") throw new Error("expected traits");
    expect(result.value.drawing).toBe("flower");
  });

  it("no organ trait gives the whole drawing", async () => {
    const ctx = moduleContext("keys");
    const taxon = await seedTaxon(ctx, await seedPack(ctx));
    const result = await traitDiagramData(ctx, { taxonId: taxon });
    expect(result).toEqual({ status: "ok", value: { traits: [], drawing: "whole" } });
  });

  it("an unknown taxon is not_found", async () => {
    const result = await traitDiagramData(moduleContext("keys"), { taxonId: "id_missing" });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("keys.not_found");
  });
});
