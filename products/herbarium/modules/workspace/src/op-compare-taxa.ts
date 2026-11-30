import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr } from "@fp/kernel";
import { contract as rulesContract } from "../../rules/contract/index.js";
import { mapDownstream } from "./common.js";
import type { In, Out } from "./types.js";

export async function compareTaxa(
  ctx: ModuleContext,
  input: In<"compare_taxa">,
): Promise<Result<Out<"compare_taxa">>> {
  const plate = await ctx.client(rulesContract).compose_plate({
    traits: input.traits,
    aTaxonId: input.aTaxonId,
    bTaxonId: input.bTaxonId,
  });
  if (isErr(plate)) return mapDownstream(plate);
  return plate;
}
