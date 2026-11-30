import { describe, expect, it } from "vitest";
import { referencePhotos } from "../src/op-reference-photos.js";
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

async function seedPhoto(ctx: ModuleContext, taxon: string, n: number): Promise<void> {
  const made = await ctx.db.insert("reference_photo", { taxon_id: taxon, url: `https://example.test/betula-${n}.jpg`, width: 800, height: 600, bytes: 1200, credit: "Photo by B. Tographer.", licence: "CC-BY-4.0" });
  if (made.status !== "ok") throw new Error("expected a photo");
}

describe("referencePhotos", () => {
  it("a taxon with three photographs returns them with their credit and licence", async () => {
    const ctx = moduleContext("keys");
    const taxon = await seedTaxon(ctx, await seedPack(ctx));
    await seedPhoto(ctx, taxon, 1);
    await seedPhoto(ctx, taxon, 2);
    await seedPhoto(ctx, taxon, 3);
    const result = await referencePhotos(ctx, { taxonId: taxon });
    expect(result).toEqual({
      status: "ok",
      value: {
        photos: [1, 2, 3].map((n) => ({
          url: `https://example.test/betula-${n}.jpg`,
          size: { width: 800, height: 600 },
          credit: { licence: "CC-BY-4.0", attribution: "Photo by B. Tographer." },
        })),
      },
    });
  });

  it("the limit bounds the list", async () => {
    const ctx = moduleContext("keys");
    const taxon = await seedTaxon(ctx, await seedPack(ctx));
    await seedPhoto(ctx, taxon, 1);
    await seedPhoto(ctx, taxon, 2);
    await seedPhoto(ctx, taxon, 3);
    const result = await referencePhotos(ctx, { taxonId: taxon, limit: 2 });
    if (result.status !== "ok") throw new Error("expected photos");
    expect(result.value.photos.map((photo) => photo.url)).toEqual([
      "https://example.test/betula-1.jpg",
      "https://example.test/betula-2.jpg",
    ]);
  });

  it("a taxon with no photograph returns an empty list", async () => {
    const ctx = moduleContext("keys");
    const taxon = await seedTaxon(ctx, await seedPack(ctx));
    expect(await referencePhotos(ctx, { taxonId: taxon })).toEqual({ status: "ok", value: { photos: [] } });
  });

  it("an unknown taxon is not_found", async () => {
    const result = await referencePhotos(moduleContext("keys"), { taxonId: "id_missing" });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("keys.not_found");
  });
});
