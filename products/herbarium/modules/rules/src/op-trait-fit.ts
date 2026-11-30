import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { missing } from "./common.js";
import { effectiveRules, loadKeyIndex } from "./key-index.js";
import { fitOf } from "./matching.js";
import type { In, Out } from "./types.js";

export async function traitFit(
  ctx: ModuleContext,
  input: In<"trait_fit">,
): Promise<Result<Out<"trait_fit">>> {
  const loaded = await loadKeyIndex(ctx, []);
  if (loaded.status === "error") return loaded;
  if (!loaded.value.taxa.has(input.taxonId)) return missing("taxon");
  const fit = fitOf(input.traits, effectiveRules(loaded.value, input.taxonId));
  const unseen = fit.unseen.slice(0, 50);
  return { status: "ok", value: { agree: fit.agree, total: fit.total, unseen } };
}
