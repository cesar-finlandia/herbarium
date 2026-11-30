import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { missing } from "./common.js";
import { differingRows } from "./diff.js";
import { loadKeyIndex } from "./key-index.js";
import type { In, Out } from "./types.js";

export async function traitDiff(
  ctx: ModuleContext,
  input: In<"trait_diff">,
): Promise<Result<Out<"trait_diff">>> {
  const loaded = await loadKeyIndex(ctx, []);
  if (loaded.status === "error") return loaded;
  if (!loaded.value.taxa.has(input.aTaxonId)) return missing("taxon");
  if (!loaded.value.taxa.has(input.bTaxonId)) return missing("taxon");
  const rows = differingRows(loaded.value, input.aTaxonId, input.bTaxonId).slice(0, 50);
  return { status: "ok", value: { differing: rows } };
}
