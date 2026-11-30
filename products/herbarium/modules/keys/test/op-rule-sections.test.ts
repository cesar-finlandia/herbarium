import { describe, expect, it } from "vitest";
import { ruleSections } from "../src/op-rule-sections.js";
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

describe("ruleSections", () => {
  it("a taxon with two rules returns two traits and two cites in the same order", async () => {
    const ctx = moduleContext("keys");
    const packId = await seedPack(ctx);
    const taxon = await seedTaxon(ctx, packId);
    await ctx.db.insert("key_rule", { pack_id: packId, taxon_id: taxon, trait: "leaf.length", value: "5", unit: "cm", section: "Leaves", quote: "Leaves 5 cm." });
    await ctx.db.insert("key_rule", { pack_id: packId, taxon_id: taxon, trait: "bark", value: "white", unit: "", section: "Bark", quote: "Bark white." });
    expect(await ruleSections(ctx, { taxonId: taxon })).toEqual({
      status: "ok",
      value: {
        traits: [{ trait: "leaf.length", value: "5", unit: "cm" }, { trait: "bark", value: "white" }],
        cites: [
          { packId, section: "Leaves", quote: "Leaves 5 cm." },
          { packId, section: "Bark", quote: "Bark white." },
        ],
      },
    });
  });

  it("a rule with an empty unit has no unit field", async () => {
    const ctx = moduleContext("keys");
    const packId = await seedPack(ctx);
    const taxon = await seedTaxon(ctx, packId);
    await ctx.db.insert("key_rule", { pack_id: packId, taxon_id: taxon, trait: "bark", value: "white", unit: "", section: "Bark", quote: "Bark white." });
    const result = await ruleSections(ctx, { taxonId: taxon });
    if (result.status !== "ok") throw new Error("expected rules");
    expect(result.value.traits).toEqual([{ trait: "bark", value: "white" }]);
  });

  it("a taxon with no rule returns two empty lists", async () => {
    const ctx = moduleContext("keys");
    const taxon = await seedTaxon(ctx, await seedPack(ctx));
    expect(await ruleSections(ctx, { taxonId: taxon })).toEqual({ status: "ok", value: { traits: [], cites: [] } });
  });

  it("an unknown taxon is not_found", async () => {
    const result = await ruleSections(moduleContext("keys"), { taxonId: "id_missing" });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("keys.not_found");
  });
});
