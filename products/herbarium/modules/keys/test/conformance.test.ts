import { describe, expect, it } from "vitest";
import type { ModuleContext } from "@fp/contract";
import { formatConformance, runConformance } from "@fp/contract/testkit";
import { contract } from "../contract/index.js";
import { provider } from "../src/provider.js";

const ENTITIES = ["key_pack", "taxon", "key_rule", "reference_photo", "licence_record"];

async function seedPack(ctx: ModuleContext): Promise<string> {
  const made = await ctx.db.insert("key_pack", { title: "Nordic key", region: "Nordics", licence: "CC-BY-4.0", source_url: "", attribution: "By A. Uthor.", taxa: 1, rules: 1, photos: 1, bytes: 128, updated_at: "2026-01-01T00:00:00.000Z" });
  if (made.status !== "ok") throw new Error("seed key_pack failed");
  await ctx.db.update("key_pack", { id: made.value.id }, { id: "id-1" });
  return "id-1";
}

async function seedTaxon(ctx: ModuleContext, packId: string): Promise<string> {
  const made = await ctx.db.insert("taxon", { pack_id: packId, parent_id: "", rank: "species", name: "Betula pendula", authority: "(L.) Roth", common_name: "Silver birch", family: "Betulaceae", description: "A slender tree.", nativity: "native", nativity_region: "label", status: "LC", status_source: "Red List 2024" });
  if (made.status !== "ok") throw new Error("seed taxon failed");
  await ctx.db.update("taxon", { id: made.value.id }, { id: "id-1" });
  await ctx.db.insert("key_rule", { pack_id: packId, taxon_id: "id-1", trait: "leaf.shape", value: "ovate", unit: "", section: "Leaves", quote: "Leaves ovate." });
  await ctx.db.insert("reference_photo", { taxon_id: "id-1", url: "https://example.test/betula.jpg", width: 800, height: 600, bytes: 1200, credit: "Photo by B. Tographer.", licence: "CC-BY-4.0" });
  return "id-1";
}

function needsTaxon(caseId: string): boolean {
  return [
    "keys.get_species#example:default",
    "keys.nativity_and_status#example:default",
    "keys.trait_diagram_data#example:default",
    "keys.rule_sections#example:default",
    "keys.reference_photos#example:default",
  ].includes(caseId);
}

describe("keys conformance", () => {
  it("the keys provider passes its conformance suite", async () => {
    let suiteCtx: ModuleContext | undefined;
    const report = await runConformance(contract, (ctx) => provider(ctx), {
      setup: async (_provider, ctx) => {
        suiteCtx = ctx;
      },
      prepare: async (caseId) => {
        const ctx = suiteCtx;
        if (ctx === undefined) return;
        for (const entity of ENTITIES) await ctx.db.delete(entity, {});
        if (caseId === "keys.pack_download_plan#example:default") await seedPack(ctx);
        if (needsTaxon(caseId)) await seedTaxon(ctx, await seedPack(ctx));
        if (caseId === "keys.import_key#error:conflict") {
          await ctx.db.insert("key_pack", { title: "label", region: "label", licence: "CC0-1.0", source_url: "", attribution: "By A. Uthor.", taxa: 0, rules: 0, photos: 0, bytes: 0, updated_at: "2026-01-01T00:00:00.000Z" });
        }
      },
    });
    expect({
      failed: report.failed,
      failures: formatConformance(report).filter((line) => line.startsWith("FAIL")),
      operations: report.operationsCovered,
      errors: report.errorsCovered,
    }).toEqual({ failed: 0, failures: [], operations: 10, errors: 8 });
  });
});
