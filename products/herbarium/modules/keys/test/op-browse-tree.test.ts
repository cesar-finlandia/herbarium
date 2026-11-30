import { describe, expect, it } from "vitest";
import { browseTree } from "../src/op-browse-tree.js";
import type { ModuleContext } from "@fp/contract";
import { moduleContext } from "./support/context.js";

async function seedPack(ctx: ModuleContext, title: string): Promise<string> {
  const made = await ctx.db.insert("key_pack", { title, region: "Nordics", licence: "CC-BY-4.0", source_url: "", attribution: "By A. Uthor.", taxa: 0, rules: 0, photos: 0, bytes: 0, updated_at: "2026-01-01T00:00:00.000Z" });
  if (made.status !== "ok") throw new Error("expected a pack");
  return made.value.id;
}

async function seedTaxon(ctx: ModuleContext, packId: string, over: Record<string, unknown>): Promise<string> {
  const made = await ctx.db.insert("taxon", { pack_id: packId, parent_id: "", rank: "species", name: "", authority: "", common_name: "", family: "", description: "", nativity: "", nativity_region: "", status: "", status_source: "", ...over });
  if (made.status !== "ok") throw new Error("expected a taxon");
  return made.value.id;
}

async function seedTree(ctx: ModuleContext, packId: string): Promise<{ family: string; genus: string }> {
  const family = await seedTaxon(ctx, packId, { rank: "family", name: "Betulaceae", family: "Betulaceae" });
  await seedTaxon(ctx, packId, { rank: "family", name: "Rosaceae", family: "Rosaceae" });
  const genus = await seedTaxon(ctx, packId, { rank: "genus", name: "Betula", parent_id: family, family: "Betulaceae" });
  await seedTaxon(ctx, packId, { rank: "genus", name: "Alnus", parent_id: family, family: "Betulaceae" });
  await seedTaxon(ctx, packId, { rank: "species", name: "Betula pendula", parent_id: genus, family: "Betulaceae" });
  return { family, genus };
}

describe("browseTree", () => {
  it("with no parent the families are listed", async () => {
    const ctx = moduleContext("keys");
    await seedTree(ctx, await seedPack(ctx, "Nordic key"));
    const result = await browseTree(ctx, {});
    if (result.status !== "ok") throw new Error("expected families");
    expect(result.value.items.map((item) => item.names.name)).toEqual(["Betulaceae", "Rosaceae"]);
  });

  it("with a family as parent its genera are listed", async () => {
    const ctx = moduleContext("keys");
    const { family } = await seedTree(ctx, await seedPack(ctx, "Nordic key"));
    const result = await browseTree(ctx, { parentId: family });
    if (result.status !== "ok") throw new Error("expected genera");
    expect(result.value.items.map((item) => item.names.name)).toEqual(["Alnus", "Betula"]);
  });

  it("with a genus as parent its species are listed", async () => {
    const ctx = moduleContext("keys");
    const { genus } = await seedTree(ctx, await seedPack(ctx, "Nordic key"));
    const result = await browseTree(ctx, { parentId: genus });
    if (result.status !== "ok") throw new Error("expected species");
    expect(result.value.items.map((item) => item.names.name)).toEqual(["Betula pendula"]);
  });

  it("the pack filter restricts the families", async () => {
    const ctx = moduleContext("keys");
    await seedTree(ctx, await seedPack(ctx, "Nordic key"));
    const other = await seedPack(ctx, "Southern key");
    await seedTaxon(ctx, other, { rank: "family", name: "Fagaceae", family: "Fagaceae" });
    const result = await browseTree(ctx, { packId: other });
    if (result.status !== "ok") throw new Error("expected families");
    expect(result.value.items.map((item) => item.names.name)).toEqual(["Fagaceae"]);
  });
});
