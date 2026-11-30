import { describe, expect, it } from "vitest";
import { packDownloadPlan } from "../src/op-pack-download-plan.js";
import type { ModuleContext } from "@fp/contract";
import { moduleContext } from "./support/context.js";

async function seedPack(ctx: ModuleContext, bytes: number): Promise<string> {
  const made = await ctx.db.insert("key_pack", { title: "Nordic key", region: "Nordics", licence: "CC-BY-4.0", source_url: "", attribution: "By A. Uthor.", taxa: 0, rules: 0, photos: 0, bytes, updated_at: "2026-01-01T00:00:00.000Z" });
  if (made.status !== "ok") throw new Error("expected a pack");
  return made.value.id;
}

describe("packDownloadPlan", () => {
  it("a pack with two photographs plans 3 files", async () => {
    const ctx = moduleContext("keys");
    const packId = await seedPack(ctx, 1000);
    const first = await ctx.db.insert("taxon", { pack_id: packId, parent_id: "", rank: "species", name: "Betula pendula", authority: "", common_name: "", family: "Betulaceae", description: "", nativity: "", nativity_region: "", status: "", status_source: "" });
    const second = await ctx.db.insert("taxon", { pack_id: packId, parent_id: "", rank: "species", name: "Betula pubescens", authority: "", common_name: "", family: "Betulaceae", description: "", nativity: "", nativity_region: "", status: "", status_source: "" });
    if (first.status !== "ok" || second.status !== "ok") throw new Error("expected taxa");
    await ctx.db.insert("reference_photo", { taxon_id: first.value.id, url: "https://example.test/a.jpg", width: 800, height: 600, bytes: 400, credit: "Photo A.", licence: "CC-BY-4.0" });
    await ctx.db.insert("reference_photo", { taxon_id: second.value.id, url: "https://example.test/b.jpg", width: 800, height: 600, bytes: 600, credit: "Photo B.", licence: "CC-BY-4.0" });
    const result = await packDownloadPlan(ctx, { packId });
    expect(result).toEqual({ status: "ok", value: { packId, files: 3, bytes: 1000, photos: 2 } });
  });

  it("an unknown pack is not_found", async () => {
    const result = await packDownloadPlan(moduleContext("keys"), { packId: "id_missing" });
    expect(result.status).toBe("error");
    if (result.status === "error") expect(result.error.code).toBe("keys.not_found");
  });

  it("the bytes equal the pack's recorded size", async () => {
    const ctx = moduleContext("keys");
    const packId = await seedPack(ctx, 12345);
    const result = await packDownloadPlan(ctx, { packId });
    expect(result).toEqual({ status: "ok", value: { packId, files: 1, bytes: 12345, photos: 0 } });
  });
});
