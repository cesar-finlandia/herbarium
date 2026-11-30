import { describe, expect, it } from "vitest";
import { getSpecies } from "../src/op-get-species.js";
import type { ModuleContext } from "@fp/contract";
import { moduleContext } from "./support/context.js";

async function seedPack(ctx: ModuleContext): Promise<string> {
  const made = await ctx.db.insert("key_pack", { title: "Nordic key", region: "Nordics", licence: "CC-BY-4.0", source_url: "", attribution: "By A. Uthor.", taxa: 0, rules: 0, photos: 0, bytes: 0, updated_at: "2026-01-01T00:00:00.000Z" });
  if (made.status !== "ok") throw new Error("expected a pack");
  return made.value.id;
}

async function seedTaxon(ctx: ModuleContext, packId: string, over: Record<string, unknown> = {}): Promise<string> {
  const made = await ctx.db.insert("taxon", { pack_id: packId, parent_id: "", rank: "species", name: "Betula pendula", authority: "(L.) Roth", common_name: "Silver birch", family: "Betulaceae", description: "A slender tree.", nativity: "", nativity_region: "", status: "", status_source: "", ...over });
  if (made.status !== "ok") throw new Error("expected a taxon");
  return made.value.id;
}

describe("getSpecies", () => {
  it("a species page has names, traits, similar species and credits", async () => {
    const ctx = moduleContext("keys");
    const packId = await seedPack(ctx);
    const genus = await seedTaxon(ctx, packId, { rank: "genus", name: "Betula", authority: "", common_name: "", description: "" });
    const species = await seedTaxon(ctx, packId, { parent_id: genus });
    const sibling = await seedTaxon(ctx, packId, { parent_id: genus, name: "Betula pubescens", authority: "", common_name: "", description: "" });
    await ctx.db.insert("key_rule", { pack_id: packId, taxon_id: species, trait: "leaf-length", value: "5", unit: "cm", section: "Leaves", quote: "Leaves 5 cm." });
    await ctx.db.insert("key_rule", { pack_id: packId, taxon_id: species, trait: "bark", value: "white", unit: "", section: "Bark", quote: "Bark white." });
    await ctx.db.insert("key_rule", { pack_id: packId, taxon_id: species, trait: "leaf-length", value: "5", unit: "cm", section: "Repeat", quote: "Again 5 cm." });
    await ctx.db.insert("reference_photo", { taxon_id: species, url: "https://example.test/betula.jpg", width: 800, height: 600, bytes: 1200, credit: "Photo by B. Tographer.", licence: "CC-BY-4.0" });
    await ctx.db.insert("licence_record", { pack_id: packId, op_id: "op-1", licence: "CC-BY-4.0", attribution: "By A. Uthor.", source_url: "", taxa_added: 3, rules_added: 2, problems_json: "[]" });
    const result = await getSpecies(ctx, { taxonId: species });
    expect(result).toEqual({
      status: "ok",
      value: {
        page: {
          head: { id: species, names: { name: "Betula pendula", authority: "(L.) Roth", commonName: "Silver birch" }, facts: { rank: "species", family: "Betulaceae", stats: { photoCount: 1, hasStatus: false } } },
          body: { traits: [{ trait: "leaf-length", value: "5", unit: "cm" }, { trait: "bark", value: "white" }], similar: [sibling], description: "A slender tree." },
          credits: ["By A. Uthor. (CC-BY-4.0)", "Photo by B. Tographer. (CC-BY-4.0)"],
        },
      },
    });
  });

  it("an unknown taxon is not_found", async () => {
    const result = await getSpecies(moduleContext("keys"), { taxonId: "id_missing" });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("keys.not_found");
  });

  it("similar species exclude the species itself and are capped at 5", async () => {
    const ctx = moduleContext("keys");
    const packId = await seedPack(ctx);
    const genus = await seedTaxon(ctx, packId, { rank: "genus", name: "Betula", authority: "", common_name: "", description: "" });
    const species = await seedTaxon(ctx, packId, { parent_id: genus, name: "Betula pendula" });
    for (const name of ["Betula a", "Betula b", "Betula c", "Betula d", "Betula e", "Betula f", "Betula g"]) {
      await seedTaxon(ctx, packId, { parent_id: genus, name, authority: "", common_name: "", description: "" });
    }
    const result = await getSpecies(ctx, { taxonId: species });
    if (result.status !== "ok") throw new Error("expected a page");
    expect(result.value.page.body.similar).toHaveLength(5);
    expect(result.value.page.body.similar).not.toContain(species);
    expect(result.value.page.body.similar).toEqual([...result.value.page.body.similar].sort());
  });

  it("a taxon with no photo has photoCount 0 and no photo credit", async () => {
    const ctx = moduleContext("keys");
    const packId = await seedPack(ctx);
    const species = await seedTaxon(ctx, packId, {});
    await ctx.db.insert("licence_record", { pack_id: packId, op_id: "op-1", licence: "CC-BY-4.0", attribution: "By A. Uthor.", source_url: "", taxa_added: 1, rules_added: 0, problems_json: "[]" });
    const result = await getSpecies(ctx, { taxonId: species });
    if (result.status !== "ok") throw new Error("expected a page");
    expect(result.value.page.head.facts.stats.photoCount).toBe(0);
    expect(result.value.page.credits).toEqual(["By A. Uthor. (CC-BY-4.0)"]);
  });
});
