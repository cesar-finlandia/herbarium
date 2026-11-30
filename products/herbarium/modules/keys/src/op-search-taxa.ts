import { ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";
import { pageOf, pageWindow, refuse } from "./common.js";
import { scoreTaxa, selectAllTaxa, selectPhotoCounts } from "./op-search-taxa-steps.js";
import { taxonHead } from "./taxon-head.js";

export async function searchTaxa(
  ctx: ModuleContext,
  input: In<"search_taxa">,
): Promise<Result<Out<"search_taxa">>> {
  if (input.query.trim() === "") return refuse("query");
  const q = input.query.trim().toLowerCase();
  const taxa = await selectAllTaxa(ctx, input.packId);
  const counts = await selectPhotoCounts(ctx);
  const scored = scoreTaxa(taxa, input.rank, q);
  const window = pageWindow(input);
  const page = scored.slice(window.offset, window.offset + window.limit + 1);
  const heads = page.map((entry) => taxonHead(entry.row, counts));
  return ok(pageOf(heads, window));
}
