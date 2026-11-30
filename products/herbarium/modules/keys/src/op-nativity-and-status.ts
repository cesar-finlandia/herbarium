import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";
import { missing } from "./common.js";
import { resolveNativity, selectTaxonRow } from "./op-nativity-and-status-steps.js";

export async function nativityAndStatus(
  ctx: ModuleContext,
  input: In<"nativity_and_status">,
): Promise<Result<Out<"nativity_and_status">>> {
  const row = await selectTaxonRow(ctx, input.taxonId);
  if (row === undefined) return missing("taxon");
  return ok(resolveNativity(row, input.region));
}
