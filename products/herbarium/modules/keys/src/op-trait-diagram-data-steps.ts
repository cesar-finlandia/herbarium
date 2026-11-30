import type { ModuleContext } from "@fp/contract";
import { buildTraits, selectTaxonRules } from "./op-get-species-steps.js";

type Row = Record<string, unknown>;

export async function selectDiagramTraits(
  ctx: ModuleContext,
  taxonId: string,
): Promise<{ trait: string; value: string; unit?: string }[]> {
  const rules = await selectTaxonRules(ctx, taxonId);
  return buildTraits(rules);
}

export function selectDrawing(
  traits: { trait: string }[],
): "leaf" | "flower" | "whole" {
  if (traits.some((entry) => entry.trait.startsWith("leaf."))) return "leaf";
  if (traits.some((entry) => entry.trait.startsWith("flower."))) return "flower";
  return "whole";
}

export async function selectTaxonRow(
  ctx: ModuleContext,
  taxonId: string,
): Promise<Row | undefined> {
  const found = await ctx.db.select("taxon", { id: taxonId });
  if (found.status !== "ok") throw new Error("keys.db: select taxon failed");
  return found.value[0];
}
