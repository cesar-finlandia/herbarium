import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { missing } from "./common.js";
import { effectiveRules, loadKeyIndex } from "./key-index.js";
import { fitOf } from "./matching.js";
import type { In, Out } from "./types.js";

export async function suggestionCheck(
  ctx: ModuleContext,
  input: In<"suggestion_check">,
): Promise<Result<Out<"suggestion_check">>> {
  const loaded = await loadKeyIndex(ctx, []);
  if (loaded.status === "error") return loaded;
  if (!loaded.value.taxa.has(input.taxonId)) return missing("taxon");
  const fit = fitOf(input.traits, effectiveRules(loaded.value, input.taxonId));
  const admitted = fit.contradicted.length === 0 && fit.agree >= 1;
  return { status: "ok", value: { admitted, agree: fit.agree, total: fit.total } };
}
