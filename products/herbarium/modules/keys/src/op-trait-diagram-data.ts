import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";
import { missing } from "./common.js";
import {
  selectDiagramTraits,
  selectDrawing,
  selectTaxonRow,
} from "./op-trait-diagram-data-steps.js";

export async function traitDiagramData(
  ctx: ModuleContext,
  input: In<"trait_diagram_data">,
): Promise<Result<Out<"trait_diagram_data">>> {
  const row = await selectTaxonRow(ctx, input.taxonId);
  if (row === undefined) return missing("taxon");
  const traits = await selectDiagramTraits(ctx, String(row["id"]));
  return ok({ traits, drawing: selectDrawing(traits) });
}
